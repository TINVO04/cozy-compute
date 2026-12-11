import {
  ANIMALS,
  ARTISAN_RECIPES,
  BARN_ANIMAL_TYPES,
  BEEHIVE_CONFIG,
  BEEHIVE_SLOT_COUNT,
  COOP_ANIMAL_TYPES,
  CROP_QUALITIES,
  FARM_COOP_PET_FAME,
  FARM_FACILITY_TIERS,
  FARM_ORDER_REROLL_COST_COIN,
  FARM_ORDER_TEMPLATES,
  FARM_TOOL_TIERS,
  FARM_XP_REWARDS,
  FARM_ZONE_UNLOCKS,
  MAX_FARM_SHOP_QUANTITY,
  ORCHARD_SLOT_COUNT,
  ORCHARD_TREES,
  POND_FISHES,
  SPRINKLER_DEFS,
  TOTAL_FARM_PLOTS,
  calculateArtisanDurationSec,
  calculateFarmSellPrice,
  generateDailyFarmOrders,
  getBeehiveProgress,
  getFarmItemMeta,
  getFarmReputationPerk,
  getOrchardTreeProgress,
  getPlotZoneId,
  getWateringCanMaxCharges,
  rollCropQuality,
  vietnamDayString,
  type AnimalType,
  type ArtisanRecipeId,
  type ArtisanStationId,
  type CropQuality,
  type FarmFacilityId,
  type FarmSubZoneId,
  type FarmToolId,
  type OrchardTreeSpecies,
  type PondFishSpecies,
  type SprinklerTier,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import type { Tx } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import {
  awardCoopFame,
  computeEffectiveSprinklerMap,
  computePlotView,
  computePondFishView,
  countApiarySynergyPlots,
  ensureDailyOrders,
  farmIdempotentMutation,
  getAnimalFeedIntervalMs,
  getFarmScarecrowQualityBonusPct,
  getOrCreateFarm,
  getSprinklerCoveredPlotIndices,
  grantFarmXp,
  isSellableProduce,
  normalizeProduceItemId,
  parseFacilities,
  parseTools,
  parseUnlockedZones,
  publishFarmDelta,
  putFarmItem,
  recordDiscoveredItem,
  requireFarmAccess,
  resolveFarmWeatherBuff,
  takeFarmItem,
  type FarmAnimalRow,
  type FarmArtisanJobRow,
  type FarmOrchardRow,
  type FarmOrderRow,
  type FarmPlotRow,
  type FarmPondFishRow,
  type FarmWarehouseItemRow,
} from './farm-core.js';

export async function unlockFarmZone(
  ctx: AppContext,
  userId: string,
  zoneId: FarmSubZoneId,
  idempotencyKey: string,
) {
  const zoneDef = FARM_ZONE_UNLOCKS[zoneId];
  if (!zoneDef) throw badRequest('invalid_zone', 'Khu vực nông trại không tồn tại.');
  if (zoneDef.defaultUnlocked) {
    throw badRequest('already_unlocked', 'Khu vực này đã được mở sẵn.');
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:zone:unlock',
    { zoneId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const unlocked = parseUnlockedZones(farm.unlocked_zones);
      if (unlocked.includes(zoneId)) {
        throw badRequest('already_unlocked', 'Khu vực này đã được mở khóa.');
      }
      if (farm.farm_level < zoneDef.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${zoneDef.requiredFarmLevel} để mở ${zoneDef.label}.`,
        );
      }

      let coinBalance = 0;
      if (zoneDef.unlockCostCoin > 0) {
        const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
        if (Number(b.rows[0]?.coin ?? 0) < zoneDef.unlockCostCoin) {
          throw badRequest('insufficient_funds', 'Không đủ Xu để mở khóa khu vực này.');
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -zoneDef.unlockCostCoin,
          reason: 'farm_zone_unlock',
          referenceId: zoneId,
          idempotencyKey: `farm:zone:${userId}:${zoneId}:${idempotencyKey}`,
          metadata: { zoneId, cost: zoneDef.unlockCostCoin },
        });
        coinBalance = ledger.balanceAfter;
      } else {
        const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
        coinBalance = Number(b.rows[0]?.coin ?? 0);
      }

      const nextZones = [...unlocked, zoneId];
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      if (zoneId === 'greenhouse' && facilities.greenhouse < 1) {
        facilities.greenhouse = 1;
      }

      await tx.query(
        'UPDATE farms SET unlocked_zones = $2, facilities = $3::jsonb, updated_at = now() WHERE id = $1',
        [farm.id, nextZones, JSON.stringify(facilities)],
      );

      if (zoneDef.freePlotIndices.length > 0) {
        await tx.query(
          'UPDATE farm_plots SET is_unlocked = true, updated_at = now() WHERE farm_id = $1 AND plot_index = ANY($2::smallint[])',
          [farm.id, [...zoneDef.freePlotIndices]],
        );
      }

      const xp = await grantFarmXp(
        tx,
        farm.id,
        zoneId === 'greenhouse' ? 40 : 30,
        zoneId === 'greenhouse' ? 20 : 15,
      );
      return {
        ok: true,
        zoneId,
        unlockedZones: nextZones,
        freePlotIndices: [...zoneDef.freePlotIndices],
        coinBalance,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'zone',
    zoneId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function installSprinkler(
  ctx: AppContext,
  userId: string,
  plotIndex: number,
  tier: SprinklerTier,
  idempotencyKey: string,
) {
  if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= TOTAL_FARM_PLOTS) {
    throw badRequest('invalid_plot_index', `Ô đất phải nằm trong 0..${TOTAL_FARM_PLOTS - 1}.`);
  }
  const def = SPRINKLER_DEFS[tier];
  if (!def) throw badRequest('invalid_sprinkler', 'Loại vòi phun không hợp lệ.');

  const zoneId = getPlotZoneId(plotIndex);
  if (zoneId === 'greenhouse') {
    throw badRequest('greenhouse_auto_moist', 'Nhà kính đã có hệ thống tưới ẩm tự động vĩnh viễn.');
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:sprinkler:install',
    { plotIndex, tier },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < def.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${def.requiredFarmLevel} để lắp ${def.name}.`,
        );
      }

      const plotRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = $2 FOR UPDATE',
        [farm.id, plotIndex],
      );
      const plot = plotRes.rows[0];
      if (!plot) throw notFound('Không tìm thấy ô đất.');
      if (!plot.is_unlocked) throw badRequest('plot_locked', 'Hãy mở khóa ô đất trước khi lắp vòi phun.');
      if (plot.sprinkler_tier >= tier) {
        throw badRequest('already_installed', 'Ô đất này đã lắp vòi phun cùng cấp hoặc cao hơn.');
      }

      // Consume sprinkler from silo if owned; otherwise purchase & install directly via Xu.
      const siloItem = await tx.query<FarmWarehouseItemRow>(
        'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
        [farm.id, def.itemId],
      );
      let paidWithItem = false;
      let coinBalance: number;
      if (siloItem.rows[0] && siloItem.rows[0].quantity >= 1) {
        await takeFarmItem(tx, farm.id, def.itemId, 1);
        paidWithItem = true;
        const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
        coinBalance = Number(b.rows[0]?.coin ?? 0);
      } else {
        const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
        if (Number(b.rows[0]?.coin ?? 0) < def.coinPrice) {
          throw badRequest('insufficient_funds', 'Không đủ Xu hoặc vật phẩm vòi phun trong kho.');
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -def.coinPrice,
          reason: 'farm_sprinkler_install',
          referenceId: `${plotIndex}:t${tier}`,
          idempotencyKey: `farm:sprinkler:${userId}:${idempotencyKey}`,
          metadata: { plotIndex, tier, itemId: def.itemId },
        });
        coinBalance = ledger.balanceAfter;
      }

      await tx.query(
        'UPDATE farm_plots SET sprinkler_tier = $3, updated_at = now() WHERE farm_id = $1 AND plot_index = $2',
        [farm.id, plotIndex, tier],
      );

      const coveredPlots = getSprinklerCoveredPlotIndices(plotIndex, tier);
      return {
        ok: true,
        plotIndex,
        tier,
        coveredPlots,
        paidWithItem,
        coinBalance,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'sprinkler',
    plotIndices: result.coveredPlots,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function removeSprinkler(
  ctx: AppContext,
  userId: string,
  plotIndex: number,
  idempotencyKey?: string,
) {
  if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= TOTAL_FARM_PLOTS) {
    throw badRequest('invalid_plot_index', `Ô đất phải nằm trong 0..${TOTAL_FARM_PLOTS - 1}.`);
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:sprinkler:remove',
    { plotIndex },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const plotRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = $2 FOR UPDATE',
        [farm.id, plotIndex],
      );
      const plot = plotRes.rows[0];
      if (!plot) throw notFound('Không tìm thấy ô đất.');
      const tier = plot.sprinkler_tier as SprinklerTier;
      if (tier !== 1 && tier !== 2) {
        throw badRequest('no_sprinkler', 'Ô đất này hiện không lắp vòi phun nước.');
      }
      const def = SPRINKLER_DEFS[tier];
      await putFarmItem(tx, farm.id, def.itemId, 1, 'supply', 'normal');
      await tx.query(
        'UPDATE farm_plots SET sprinkler_tier = 0, updated_at = now() WHERE farm_id = $1 AND plot_index = $2',
        [farm.id, plotIndex],
      );
      return {
        ok: true,
        plotIndex,
        removedTier: tier,
        returnedItemId: def.itemId,
        coveredPlots: getSprinklerCoveredPlotIndices(plotIndex, tier),
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'sprinkler',
    plotIndices: result.coveredPlots,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function plantOrchardOrBeehive(
  ctx: AppContext,
  userId: string,
  params: { kind: 'orchard_tree' | 'beehive'; slotIndex: number; species?: OrchardTreeSpecies },
  idempotencyKey?: string,
) {
  const maxSlots = params.kind === 'orchard_tree' ? ORCHARD_SLOT_COUNT : BEEHIVE_SLOT_COUNT;
  if (!Number.isInteger(params.slotIndex) || params.slotIndex < 0 || params.slotIndex >= maxSlots) {
    throw badRequest('invalid_slot', `Vị trí phải nằm trong 0..${maxSlots - 1}.`);
  }

  if (params.kind === 'orchard_tree') {
    if (!params.species || !ORCHARD_TREES[params.species]) {
      throw badRequest('invalid_species', 'Loài cây ăn trái không tồn tại.');
    }
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    `farm:${params.kind}:plant`,
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const unlocked = parseUnlockedZones(farm.unlocked_zones);
      if (!unlocked.includes('orchard_grove')) {
        throw badRequest('zone_locked', 'Hãy mở khóa Vườn Cây Ăn Trái & Trại Ong trước.');
      }

      const existing = await tx.query<FarmOrchardRow>(
        'SELECT * FROM farm_orchard_trees WHERE farm_id = $1 AND kind = $2 AND slot_index = $3',
        [farm.id, params.kind, params.slotIndex],
      );
      if (existing.rows[0]) {
        throw badRequest('slot_occupied', 'Vị trí này đã có cây hoặc thùng ong.');
      }

      const now = ctx.now();
      if (params.kind === 'orchard_tree') {
        const treeDef = ORCHARD_TREES[params.species!];
        if (farm.farm_level < treeDef.unlockLevel) {
          throw badRequest(
            'farm_level_required',
            `Cần Nông Trại cấp ${treeDef.unlockLevel} để trồng ${treeDef.name}.`,
          );
        }
        await takeFarmItem(tx, farm.id, treeDef.saplingItemId, 1);
        await tx.query(
          `INSERT INTO farm_orchard_trees (farm_id, kind, slot_index, species_id, planted_at)
           VALUES ($1, 'orchard_tree', $2, $3, $4)`,
          [farm.id, params.slotIndex, treeDef.species, now],
        );
        const xp = await grantFarmXp(tx, farm.id, 10);
        return {
          ok: true,
          kind: 'orchard_tree' as const,
          slotIndex: params.slotIndex,
          species: treeDef.species,
          plantedAt: now.toISOString(),
          level: xp.level,
          leveledUp: xp.leveledUp,
        };
      } else {
        if (farm.farm_level < BEEHIVE_CONFIG.unlockLevel) {
          throw badRequest(
            'farm_level_required',
            `Cần Nông Trại cấp ${BEEHIVE_CONFIG.unlockLevel} để đặt thùng ong.`,
          );
        }
        await takeFarmItem(tx, farm.id, BEEHIVE_CONFIG.itemId, 1);
        await tx.query(
          `INSERT INTO farm_orchard_trees (farm_id, kind, slot_index, species_id, planted_at)
           VALUES ($1, 'beehive', $2, 'langstroth', $3)`,
          [farm.id, params.slotIndex, now],
        );
        const xp = await grantFarmXp(tx, farm.id, 10);
        return {
          ok: true,
          kind: 'beehive' as const,
          slotIndex: params.slotIndex,
          installedAt: now.toISOString(),
          level: xp.level,
          leveledUp: xp.leveledUp,
        };
      }
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: params.kind === 'orchard_tree' ? 'orchard' : 'beehive',
    slotIndex: params.slotIndex,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function removeOrchardTree(
  ctx: AppContext,
  userId: string,
  params: { kind: 'orchard_tree' | 'beehive'; slotIndex: number },
  idempotencyKey?: string,
) {
  const maxSlots = params.kind === 'orchard_tree' ? ORCHARD_SLOT_COUNT : BEEHIVE_SLOT_COUNT;
  if (!Number.isInteger(params.slotIndex) || params.slotIndex < 0 || params.slotIndex >= maxSlots) {
    throw badRequest('invalid_slot', `Vị trí phải nằm trong 0..${maxSlots - 1}.`);
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    `farm:${params.kind}:remove`,
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const rowRes = await tx.query<FarmOrchardRow>(
        'SELECT * FROM farm_orchard_trees WHERE farm_id = $1 AND kind = $2 AND slot_index = $3 FOR UPDATE',
        [farm.id, params.kind, params.slotIndex],
      );
      const row = rowRes.rows[0];
      if (!row) throw notFound('Không có cây ăn trái hoặc thùng ong tại vị trí này.');

      let returnedItemId: string | null = null;
      if (params.kind === 'beehive') {
        await putFarmItem(tx, farm.id, BEEHIVE_CONFIG.itemId, 1, 'supply', 'normal');
        returnedItemId = BEEHIVE_CONFIG.itemId;
      }

      await tx.query('DELETE FROM farm_orchard_trees WHERE id = $1', [row.id]);
      return {
        ok: true,
        kind: params.kind,
        slotIndex: params.slotIndex,
        removedSpecies: row.species_id,
        returnedItemId,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: params.kind === 'orchard_tree' ? 'orchard' : 'beehive',
    slotIndex: params.slotIndex,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function harvestOrchardOrBeehive(
  ctx: AppContext,
  userId: string,
  params: { kind: 'orchard_tree' | 'beehive'; slotIndex: number },
  idempotencyKey?: string,
) {
  const maxSlots = params.kind === 'orchard_tree' ? ORCHARD_SLOT_COUNT : BEEHIVE_SLOT_COUNT;
  if (!Number.isInteger(params.slotIndex) || params.slotIndex < 0 || params.slotIndex >= maxSlots) {
    throw badRequest('invalid_slot', `Vị trí phải nằm trong 0..${maxSlots - 1}.`);
  }

  const weatherBuff = await resolveFarmWeatherBuff(ctx);
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    `farm:${params.kind}:harvest`,
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const rowRes = await tx.query<FarmOrchardRow>(
        'SELECT * FROM farm_orchard_trees WHERE farm_id = $1 AND kind = $2 AND slot_index = $3 FOR UPDATE',
        [farm.id, params.kind, params.slotIndex],
      );
      const row = rowRes.rows[0];
      if (!row) throw notFound('Không tìm thấy cây ăn trái hoặc thùng ong tại vị trí này.');

      const now = ctx.now();
      const nowMs = now.getTime();
      const scarecrowQualityBonusPct = await getFarmScarecrowQualityBonusPct(tx, farm.id, nowMs);

      if (params.kind === 'orchard_tree') {
        const treeDef = ORCHARD_TREES[row.species_id as OrchardTreeSpecies];
        if (!treeDef) throw notFound('Loài cây không hợp lệ.');
        const progress = getOrchardTreeProgress(row.planted_at, row.last_harvest_at, treeDef, nowMs);
        if (!progress.readyToHarvest) {
          throw badRequest('not_ready', 'Cây ăn trái chưa đến kỳ thu hoạch.');
        }

        const span = Math.max(0, treeDef.yieldMax - treeDef.yieldMin);
        const qty = treeDef.yieldMin + (span > 0 ? Math.floor(ctx.rng() * (span + 1)) : 0);
        const quality = rollCropQuality(ctx.rng, {
          isMoist: true,
          farmLevel: farm.farm_level,
          zoneQualityBonusPct: FARM_ZONE_UNLOCKS.orchard_grove.qualityBonusPct,
          scarecrowQualityBonusPct,
        });

        await putFarmItem(tx, farm.id, treeDef.harvestItemId, qty, 'orchard', quality);
        await recordDiscoveredItem(tx, farm.id, treeDef.harvestItemId);
        await tx.query('UPDATE farm_orchard_trees SET last_harvest_at = $2, updated_at = $2 WHERE id = $1', [
          row.id,
          now,
        ]);

        const xpEarned = treeDef.harvestXp + CROP_QUALITIES[quality].xpBonus;
        const xp = await grantFarmXp(tx, farm.id, xpEarned);
        return {
          ok: true,
          kind: 'orchard_tree' as const,
          slotIndex: params.slotIndex,
          harvestedItem: treeDef.harvestItemId,
          quantity: qty,
          quality,
          xpEarned,
          level: xp.level,
          leveledUp: xp.leveledUp,
        };
      } else {
        const plotsRes = await tx.query<FarmPlotRow>(
          'SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC',
          [farm.id],
        );
        const tools = parseTools(farm.tools);
        const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
        const sprinklerMap = computeEffectiveSprinklerMap(plotsRes.rows);
        const computedPlots = plotsRes.rows.map((p) =>
          computePlotView(p, sprinklerMap.get(p.plot_index) ?? 0, tools, facilities, weatherBuff, nowMs),
        );
        const synergyPlots = countApiarySynergyPlots(computedPlots);

        const progress = getBeehiveProgress(row.planted_at, row.last_harvest_at, synergyPlots, nowMs);
        if (!progress.readyToHarvest) {
          throw badRequest('not_ready', 'Thùng ong chưa đủ mật để thu hoạch.');
        }

        const quality = rollCropQuality(ctx.rng, {
          isMoist: true,
          farmLevel: farm.farm_level,
          zoneQualityBonusPct:
            FARM_ZONE_UNLOCKS.orchard_grove.qualityBonusPct + (progress.synergyActive ? 10 : 0),
          scarecrowQualityBonusPct,
        });
        await putFarmItem(tx, farm.id, progress.outputItemId, 1, 'animal_product', quality);
        await recordDiscoveredItem(tx, farm.id, progress.outputItemId);
        await tx.query('UPDATE farm_orchard_trees SET last_harvest_at = $2, updated_at = $2 WHERE id = $1', [
          row.id,
          now,
        ]);

        const xpEarned = BEEHIVE_CONFIG.harvestXp + CROP_QUALITIES[quality].xpBonus;
        const xp = await grantFarmXp(tx, farm.id, xpEarned);
        return {
          ok: true,
          kind: 'beehive' as const,
          slotIndex: params.slotIndex,
          harvestedItem: progress.outputItemId,
          quantity: 1,
          quality,
          synergyActive: progress.synergyActive,
          xpEarned,
          level: xp.level,
          leveledUp: xp.leveledUp,
        };
      }
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: params.kind === 'orchard_tree' ? 'orchard' : 'beehive',
    slotIndex: params.slotIndex,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function petAnimal(
  ctx: AppContext,
  callerId: string,
  animalId: string,
  farmOwnerId?: string,
  idempotencyKey?: string,
) {
  const targetOwnerId = farmOwnerId ?? callerId;
  const isGuest = targetOwnerId !== callerId;
  if (isGuest) await requireFarmAccess(ctx, callerId, targetOwnerId);

  const result = await farmIdempotentMutation(
    ctx,
    callerId,
    targetOwnerId,
    idempotencyKey,
    'farm:animal:pet',
    { animalId, targetOwnerId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, targetOwnerId);
      const res = await tx.query<FarmAnimalRow>(
        'SELECT * FROM farm_animals WHERE id = $1 AND farm_id = $2 FOR UPDATE',
        [animalId, farm.id],
      );
      const animal = res.rows[0];
      if (!animal) throw notFound('Không tìm thấy vật nuôi.');
      const def = Object.values(ANIMALS).find((a) => a.type === animal.animal_type);
      if (!def) throw notFound('Loài vật nuôi không hợp lệ.');

      const now = ctx.now();
      if (animal.petted_at && now.getTime() - animal.petted_at.getTime() < def.petCooldownSec * 1000) {
        throw badRequest('pet_cooldown', 'Vật nuôi vừa được vuốt ve, hãy chờ thêm một lát.');
      }

      const newHappiness = Math.min(100, animal.happiness + def.petHappinessBoost);
      const newAffection = (animal.affection_xp ?? 0) + 15;
      await tx.query(
        'UPDATE farm_animals SET happiness = $2, affection_xp = $3, petted_at = $4, updated_at = $4 WHERE id = $1',
        [animal.id, newHappiness, newAffection, now],
      );

      let fameAwarded = 0;
      let dailyCoopFameRemaining: number | undefined;
      let xpEarned = 0;
      let level = farm.farm_level;
      let leveledUp = false;

      if (isGuest) {
        const coop = await awardCoopFame(
          tx,
          ctx,
          callerId,
          FARM_COOP_PET_FAME,
          'farm_help',
          `farm:pet:${animal.id}:${Math.floor(now.getTime() / (def.petCooldownSec * 1000))}:${callerId}`,
        );
        fameAwarded = coop.fameAwarded;
        dailyCoopFameRemaining = coop.remaining;
      } else {
        xpEarned = FARM_XP_REWARDS.petAnimal;
        const xp = await grantFarmXp(tx, farm.id, xpEarned);
        level = xp.level;
        leveledUp = xp.leveledUp;
      }

      return {
        ok: true,
        animalId: animal.id,
        happiness: newHappiness,
        affectionXp: newAffection,
        pettedAt: now.toISOString(),
        isGuestHelper: isGuest,
        fameAwarded,
        dailyCoopFameRemaining,
        xpEarned,
        level,
        leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: targetOwnerId,
    actorId: callerId,
    kind: 'animal',
    animalId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function collectAnimalProduceTx(ctx: AppContext, tx: Tx, userId: string, animalId: string) {
  const farm = await getOrCreateFarm(tx, userId);
  const r = await tx.query<FarmAnimalRow>(
    'SELECT * FROM farm_animals WHERE farm_id = $1 AND id = $2 FOR UPDATE',
    [farm.id, animalId],
  );
  const animal = r.rows[0];
  const def = Object.values(ANIMALS).find((a) => a.type === animal?.animal_type);
  if (!animal || !def) throw notFound('Không tìm thấy vật nuôi.');

  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const intervalMs = getAnimalFeedIntervalMs(animal.animal_type, facilities);
  const now = ctx.now();

  if (
    !animal.fed_at ||
    (animal.last_yield_at && animal.last_yield_at >= animal.fed_at) ||
    now.getTime() - animal.fed_at.getTime() < intervalMs
  ) {
    throw badRequest('not_ready', 'Vật nuôi chưa có sản phẩm.');
  }

  const housingLevel = def.housingKind === 'coop' ? facilities.coop : facilities.barn;
  const housingTier = FARM_FACILITY_TIERS[def.housingKind].find((t) => t.level === housingLevel);
  const qualityBonusPct =
    (housingTier?.qualityBonusPct ?? 0) +
    (animal.happiness >= 90 ? 15 : animal.happiness >= 75 ? 6 : 0) +
    Math.min(10, Math.floor((animal.affection_xp ?? 0) / 30));

  const scarecrowQualityBonusPct = await getFarmScarecrowQualityBonusPct(tx, farm.id, now.getTime());
  const quality: CropQuality =
    animal.happiness >= 80
      ? rollCropQuality(ctx.rng, {
          isMoist: true,
          farmLevel: farm.farm_level,
          zoneQualityBonusPct: qualityBonusPct,
          scarecrowQualityBonusPct,
        })
      : 'normal';

  const bonusYield = animal.happiness >= 95 && (animal.affection_xp ?? 0) >= 50 && ctx.rng() < 0.35 ? 1 : 0;
  const quantity = 1 + bonusYield;

  await putFarmItem(tx, farm.id, def.yieldItemId, quantity, 'animal_product', quality);
  await recordDiscoveredItem(tx, farm.id, def.yieldItemId);
  await tx.query('UPDATE farm_animals SET last_yield_at = $2, updated_at = $2 WHERE id = $1', [
    animal.id,
    now,
  ]);

  const xpEarned = FARM_XP_REWARDS.collectAnimal + CROP_QUALITIES[quality].xpBonus;
  const xp = await grantFarmXp(tx, farm.id, xpEarned);

  return {
    ok: true,
    animalId: animal.id,
    yieldItemId: def.yieldItemId,
    quantity,
    quality,
    xpEarned,
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

export async function collectAnimalProduce(
  ctx: AppContext,
  userId: string,
  animalId: string,
  idempotencyKey?: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:animal:collect',
    { animalId },
    (tx) => collectAnimalProduceTx(ctx, tx, userId, animalId),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'animal',
    animalId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function assertHousingCapacityTx(
  tx: Tx,
  farmId: string,
  animalType: AnimalType,
  facilities: ReturnType<typeof parseFacilities>,
): Promise<void> {
  const def = ANIMALS[animalType];
  const isCoop = def.housingKind === 'coop';
  const types = isCoop ? COOP_ANIMAL_TYPES : BARN_ANIMAL_TYPES;
  const level = isCoop ? facilities.coop : facilities.barn;
  const tierDef = FARM_FACILITY_TIERS[def.housingKind].find((t) => t.level === level);
  const maxCap = tierDef?.capacity ?? 6;

  const count = await tx.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM farm_animals WHERE farm_id = $1 AND animal_type = ANY($2::text[])',
    [farmId, [...types]],
  );
  if ((count.rows[0]?.n ?? 0) >= maxCap) {
    throw badRequest(
      'barn_full',
      isCoop
        ? `Chuồng gia cầm đã đầy (${maxCap} con). Hãy nâng cấp Chuồng Gia Cầm!`
        : `Chuồng gia súc đã đầy (${maxCap} con). Hãy nâng cấp Chuồng Gia Súc!`,
    );
  }
}

export function zoneForAnimalType(animalType: AnimalType): string {
  if (animalType === 'chicken' || animalType === 'duck') return 'barn_poultry';
  if (animalType === 'cow') return 'barn_cattle';
  if (animalType === 'pig') return 'barn_pig';
  return 'barn_goat';
}

export async function buyAnimalDirect(
  ctx: AppContext,
  userId: string,
  animalType: AnimalType,
  idempotencyKey: string,
  customName?: string,
) {
  const def = ANIMALS[animalType];
  if (!def) throw badRequest('invalid_animal', 'Loài vật nuôi không tồn tại.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:animal:buy',
    { animalType, customName },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      await assertHousingCapacityTx(tx, farm.id, animalType, facilities);

      const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
      if (Number(b.rows[0]?.coin ?? 0) < def.stockPrice) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để mua vật nuôi này.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -def.stockPrice,
        reason: 'farm_animal_buy',
        referenceId: animalType,
        idempotencyKey: `farm:animal:buy:${userId}:${idempotencyKey}`,
        metadata: { animalType, cost: def.stockPrice },
      });

      const name = customName?.trim().slice(0, 32) || def.name;
      const inserted = await tx.query<FarmAnimalRow>(
        `INSERT INTO farm_animals (farm_id, animal_type, name, zone_id, happiness)
         VALUES ($1, $2, $3, $4, 60)
         RETURNING *`,
        [farm.id, animalType, name, zoneForAnimalType(animalType)],
      );
      const row = inserted.rows[0]!;
      return {
        ok: true,
        animal: {
          id: row.id,
          animalType: row.animal_type as AnimalType,
          type: row.animal_type,
          name: row.name,
          happiness: row.happiness,
        },
        coinBalance: ledger.balanceAfter,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'animal',
    animalId: result.animal.id,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function sellAnimal(ctx: AppContext, userId: string, animalId: string, idempotencyKey: string) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:animal:sell',
    { animalId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const r = await tx.query<FarmAnimalRow>(
        'SELECT * FROM farm_animals WHERE farm_id = $1 AND id = $2 FOR UPDATE',
        [farm.id, animalId],
      );
      const animal = r.rows[0];
      if (!animal) throw notFound('Không tìm thấy vật nuôi cần bán.');
      const def = Object.values(ANIMALS).find((a) => a.type === animal.animal_type);
      const sellCoin = Math.max(25, Math.round((def?.stockPrice ?? 60) * 0.6));

      await tx.query('DELETE FROM farm_animals WHERE id = $1', [animal.id]);
      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: sellCoin,
        reason: 'farm_animal_sell',
        referenceId: animal.id,
        idempotencyKey: `farm:animal:sell:${userId}:${animal.id}`,
        metadata: { animalType: animal.animal_type, name: animal.name, sellCoin },
      });

      return {
        ok: true,
        animalId: animal.id,
        animalType: animal.animal_type as AnimalType,
        name: animal.name,
        coinEarned: sellCoin,
        coinBalance: ledger.balanceAfter,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'animal',
    animalId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function feedPondFishTx(ctx: AppContext, tx: Tx, userId: string, fishId: string) {
  const farm = await getOrCreateFarm(tx, userId);
  const r = await tx.query<FarmPondFishRow>(
    'SELECT * FROM farm_pond_fishes WHERE farm_id = $1 AND id = $2 FOR UPDATE',
    [farm.id, fishId],
  );
  const fish = r.rows[0];
  const def = POND_FISHES[fish?.fish_species as PondFishSpecies];
  if (!fish || !def) throw notFound('Không tìm thấy cá trong ao.');
  if (fish.fed_at) throw badRequest('already_fed', 'Cá đã được cho ăn.');

  await takeFarmItem(tx, farm.id, def.feedItemIds[0]!, 1);
  const now = ctx.now();
  await tx.query('UPDATE farm_pond_fishes SET fed_at = $2, updated_at = $2 WHERE id = $1', [fish.id, now]);
  const xp = await grantFarmXp(tx, farm.id, 6);
  return {
    ok: true,
    fishId: fish.id,
    fedAt: now.toISOString(),
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

export async function harvestPondFishTx(ctx: AppContext, tx: Tx, userId: string, fishId: string) {
  const farm = await getOrCreateFarm(tx, userId);
  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const r = await tx.query<FarmPondFishRow>(
    'SELECT * FROM farm_pond_fishes WHERE farm_id = $1 AND id = $2 FOR UPDATE',
    [farm.id, fishId],
  );
  const fish = r.rows[0];
  const def = POND_FISHES[fish?.fish_species as PondFishSpecies];
  if (!fish || !def) throw notFound('Không tìm thấy cá trong ao.');

  const nowMs = ctx.now().getTime();
  const computed = computePondFishView(fish, facilities.aerator, nowMs);
  if (!computed.readyToHarvest) {
    throw badRequest('not_ready', 'Cá chưa đến kỳ thu hoạch.');
  }

  const quality: CropQuality =
    computed.stage === 'specialty' ? 'gold' : computed.stage === 'adult' ? 'silver' : 'normal';
  const bonusFish = facilities.aerator >= 2 && computed.stage === 'specialty' && ctx.rng() < 0.35 ? 1 : 0;
  const quantity = 1 + bonusFish;

  await putFarmItem(tx, farm.id, def.harvestItemId, quantity, 'animal_product', quality);
  await recordDiscoveredItem(tx, farm.id, def.harvestItemId);
  await tx.query('DELETE FROM farm_pond_fishes WHERE id = $1', [fish.id]);

  const xpEarned = FARM_XP_REWARDS.pondHarvest + CROP_QUALITIES[quality].xpBonus;
  const xp = await grantFarmXp(tx, farm.id, xpEarned);

  return {
    ok: true,
    fishId: fish.id,
    harvestedItem: def.harvestItemId,
    quantity,
    quality,
    weightKg: computed.weightKg,
    stage: computed.stage,
    xpEarned,
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

export async function feedPondFish(ctx: AppContext, userId: string, fishId: string, idempotencyKey?: string) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:pond:feed',
    { fishId },
    (tx) => feedPondFishTx(ctx, tx, userId, fishId),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'pond',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function harvestPondFish(
  ctx: AppContext,
  userId: string,
  fishId: string,
  idempotencyKey?: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:pond:harvest',
    { fishId },
    (tx) => harvestPondFishTx(ctx, tx, userId, fishId),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'pond',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function startArtisanJob(
  ctx: AppContext,
  userId: string,
  params: {
    stationId?: ArtisanStationId;
    recipeId: ArtisanRecipeId;
    quantity?: number;
    quality?: CropQuality;
  },
  idempotencyKey: string,
) {
  const recipe = ARTISAN_RECIPES[params.recipeId];
  if (!recipe) throw badRequest('invalid_recipe', 'Công thức chế biến không tồn tại.');
  if (params.stationId && params.stationId !== recipe.stationId) {
    throw badRequest('station_mismatch', 'Công thức này không thuộc dây chuyền chế biến đã chọn.');
  }
  const qty = params.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
    throw badRequest('invalid_quantity', 'Số mẻ chế biến phải từ 1 đến 10.');
  }

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:artisan:start',
    { recipeId: params.recipeId, quantity: qty, quality: params.quality ?? null },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < recipe.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${recipe.requiredFarmLevel} để chế biến ${recipe.name}.`,
        );
      }

      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      const millTier = FARM_FACILITY_TIERS.artisan_mill.find((t) => t.level === facilities.artisan_mill);
      const maxSlots = millTier?.capacity ?? 2;

      const activeJobs = await tx.query<FarmArtisanJobRow>(
        `SELECT * FROM farm_artisan_jobs WHERE farm_id = $1 AND status = 'processing' FOR UPDATE`,
        [farm.id],
      );
      if (activeJobs.rows.length >= maxSlots) {
        throw badRequest(
          'workshop_full',
          `Xưởng chế biến đang chạy tối đa ${maxSlots} dây chuyền. Hãy thu thành phẩm hoặc nâng cấp xưởng!`,
        );
      }

      const usedStationSlots = new Set(
        activeJobs.rows.filter((j) => j.station_id === recipe.stationId).map((j) => j.slot_index),
      );
      let slotIndex = 0;
      while (usedStationSlots.has(slotIndex)) slotIndex++;

      const qualityRank: Record<CropQuality, number> = { normal: 0, silver: 1, gold: 2, prismatic: 3 };
      const rankToQuality: CropQuality[] = ['normal', 'silver', 'gold', 'prismatic'];
      // Use the LOWEST quality across all ingredients to prevent quality laundering,
      // AND record exact consumed quality breakdown so cancelling refunds exact tiers!
      let minInputRank = 3;
      const consumedInputs: Array<{ itemId: string; breakdown: Record<CropQuality, number> }> = [];

      for (const ing of recipe.inputs) {
        const res = await takeFarmItem(tx, farm.id, ing.itemId, ing.quantity * qty, params.quality);
        consumedInputs.push({ itemId: ing.itemId, breakdown: res.breakdown });
        if (qualityRank[res.consumedQuality] < minInputRank) {
          minInputRank = qualityRank[res.consumedQuality];
        }
      }

      const inputQuality = params.quality ?? rankToQuality[minInputRank]!;
      const durationSec = calculateArtisanDurationSec(recipe, facilities.artisan_mill) * qty;
      const now = ctx.now();
      const readyAt = new Date(now.getTime() + durationSec * 1000);
      const outputQuantity = recipe.outputQuantity * qty;

      const inserted = await tx.query<FarmArtisanJobRow>(
        `INSERT INTO farm_artisan_jobs (
           farm_id, station_id, slot_index, recipe_id, input_quality, quantity,
           started_at, ready_at, output_item_id, output_quantity, output_quality, status, consumed_inputs
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'processing', $12::jsonb)
         RETURNING *`,
        [
          farm.id,
          recipe.stationId,
          slotIndex,
          recipe.id,
          inputQuality,
          qty,
          now,
          readyAt,
          recipe.outputItemId,
          outputQuantity,
          inputQuality,
          JSON.stringify(consumedInputs),
        ],
      );
      const job = inserted.rows[0]!;
      return {
        ok: true,
        job: {
          id: job.id,
          stationId: job.station_id as ArtisanStationId,
          slotIndex: job.slot_index,
          recipeId: job.recipe_id as ArtisanRecipeId,
          inputQuality: job.input_quality,
          quantity: job.quantity,
          startedAt: job.started_at.toISOString(),
          readyAt: job.ready_at.toISOString(),
          outputItemId: job.output_item_id,
          outputQuantity: job.output_quantity,
          status: 'processing' as const,
          progressPct: 0,
        },
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'artisan',
    stationId: recipe.stationId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function collectArtisanJob(
  ctx: AppContext,
  userId: string,
  jobId: string,
  idempotencyKey: string,
) {
  let stationId: ArtisanStationId = 'grain_mill';
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:artisan:collect',
    { jobId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const jobRes = await tx.query<FarmArtisanJobRow>(
        'SELECT * FROM farm_artisan_jobs WHERE id = $1 AND farm_id = $2 FOR UPDATE',
        [jobId, farm.id],
      );
      const job = jobRes.rows[0];
      if (!job) throw notFound('Không tìm thấy mẻ chế biến.');
      if (job.status !== 'processing') {
        throw conflict('already_collected', 'Mẻ chế biến này đã được thu hoạch hoặc hủy.');
      }
      if (ctx.now().getTime() < job.ready_at.getTime()) {
        throw badRequest('not_ready', 'Thành phẩm chế biến chưa hoàn tất.');
      }

      stationId = job.station_id as ArtisanStationId;
      await putFarmItem(tx, farm.id, job.output_item_id, job.output_quantity, 'artisan', job.output_quality);
      await recordDiscoveredItem(tx, farm.id, job.output_item_id);
      await tx.query(`UPDATE farm_artisan_jobs SET status = 'collected', updated_at = now() WHERE id = $1`, [
        job.id,
      ]);

      const recipe = ARTISAN_RECIPES[job.recipe_id as ArtisanRecipeId];
      const xpEarned = (recipe?.xpReward ?? FARM_XP_REWARDS.artisanCollect) * job.quantity;
      const xp = await grantFarmXp(tx, farm.id, xpEarned);

      return {
        ok: true,
        jobId: job.id,
        outputItemId: job.output_item_id,
        quantity: job.output_quantity,
        quality: job.output_quality,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'artisan',
    stationId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function cancelArtisanJob(
  ctx: AppContext,
  userId: string,
  jobId: string,
  idempotencyKey: string,
) {
  let stationId: ArtisanStationId = 'grain_mill';
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:artisan:cancel',
    { jobId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const jobRes = await tx.query<FarmArtisanJobRow>(
        'SELECT * FROM farm_artisan_jobs WHERE id = $1 AND farm_id = $2 FOR UPDATE',
        [jobId, farm.id],
      );
      const job = jobRes.rows[0];
      if (!job) throw notFound('Không tìm thấy mẻ chế biến.');
      if (job.status !== 'processing') {
        throw conflict('invalid_state', 'Không thể hủy mẻ chế biến đã hoàn tất.');
      }

      stationId = job.station_id as ArtisanStationId;
      const recipe = ARTISAN_RECIPES[job.recipe_id as ArtisanRecipeId];
      const storedInputs = Array.isArray(job.consumed_inputs) ? job.consumed_inputs : null;
      if (storedInputs && storedInputs.length > 0) {
        for (const entry of storedInputs) {
          const meta = getFarmItemMeta(entry.itemId);
          for (const q of ['normal', 'silver', 'gold', 'prismatic'] as const) {
            const qty = Math.max(0, Math.floor(Number(entry.breakdown?.[q] ?? 0)));
            if (qty > 0) {
              await putFarmItem(tx, farm.id, entry.itemId, qty, meta?.dbCategory ?? 'crop', q);
            }
          }
        }
      } else if (recipe) {
        for (const ing of recipe.inputs) {
          const meta = getFarmItemMeta(ing.itemId);
          await putFarmItem(
            tx,
            farm.id,
            ing.itemId,
            ing.quantity * job.quantity,
            meta?.dbCategory ?? 'crop',
            job.input_quality,
          );
        }
      }

      await tx.query(`UPDATE farm_artisan_jobs SET status = 'cancelled', updated_at = now() WHERE id = $1`, [
        job.id,
      ]);

      return { ok: true, jobId: job.id, refunded: Boolean(recipe) };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'artisan',
    stationId,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function getDailyFarmOrders(ctx: AppContext, userId: string) {
  const farm = await getOrCreateFarm(ctx.db, userId);
  const { dayKey } = vietnamDayString(ctx.now());
  const rows = await ensureDailyOrders(ctx.db, farm.id, farm.farm_level, dayKey);
  return {
    dayKey,
    orders: rows.map((o) => {
      const tpl = FARM_ORDER_TEMPLATES.find((t) => t.id === o.template_id);
      return {
        id: o.id,
        templateId: o.template_id,
        tier: o.tier,
        title: o.title,
        clientName: o.client_name,
        description: o.description,
        items: o.requirements,
        bonusPercent: tpl?.bonusPercent ?? 35,
        rewardCoin: o.reward_coin,
        rewardXp: o.reward_xp,
        rewardFame: o.reward_fame,
        rewardReputation: o.reward_reputation,
        completed: o.status === 'completed',
        completedAt: o.completed_at ? o.completed_at.toISOString() : null,
      };
    }),
  };
}

export async function fulfillFarmOrder(
  ctx: AppContext,
  userId: string,
  orderId: string,
  idempotencyKey: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:order:fulfill',
    { orderId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const { dayKey } = vietnamDayString(ctx.now());
      const orderRes = await tx.query<FarmOrderRow>(
        'SELECT * FROM farm_orders WHERE id = $1 AND farm_id = $2 FOR UPDATE',
        [orderId, farm.id],
      );
      const order = orderRes.rows[0];
      if (!order) throw notFound('Không tìm thấy đơn hàng nông trại.');
      if (order.status === 'completed') {
        throw conflict('order_completed', 'Đơn hàng này đã được giao xong hôm nay.');
      }

      let exactConsumedValue = 0;
      for (const req of order.requirements) {
        const taken = await takeFarmItem(tx, farm.id, req.itemId, req.quantity);
        const meta = getFarmItemMeta(req.itemId);
        if (meta) {
          for (const q of ['normal', 'silver', 'gold', 'prismatic'] as const) {
            const qty = taken.breakdown[q];
            if (qty > 0) {
              exactConsumedValue += calculateFarmSellPrice(meta.sellPrice, qty, q, farm.farm_level);
            }
          }
        }
      }

      const tpl = FARM_ORDER_TEMPLATES.find((t) => t.id === order.template_id);
      const bonusPct = tpl?.bonusPercent ?? 35;
      const finalRewardCoin = Math.max(
        order.reward_coin,
        Math.round(exactConsumedValue * (1 + bonusPct / 100)),
      );

      const now = ctx.now();
      await tx.query(
        `UPDATE farm_orders SET status = 'completed', reward_coin = $3, completed_at = $2 WHERE id = $1`,
        [order.id, now, finalRewardCoin],
      );

      // Sync completion into farm_contract_completions so Resident Quests (gardener/supplier) progress seamlessly.
      await tx.query(
        `INSERT INTO farm_contract_completions (farm_id, contract_id, day)
         VALUES ($1, $2, $3::date)
         ON CONFLICT DO NOTHING`,
        [farm.id, order.template_id, dayKey],
      );

      const coinLedger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: finalRewardCoin,
        reason: 'farm_order_fulfill',
        referenceId: order.id,
        idempotencyKey: `farm:order:${order.id}:coin`,
        metadata: { templateId: order.template_id, dayKey, finalRewardCoin },
      });

      let fameBalance = 0;
      if (order.reward_fame > 0) {
        fameBalance = (
          await postLedger(tx, {
            userId,
            currency: 'fame',
            amount: order.reward_fame,
            reason: 'farm_order_fulfill',
            referenceId: order.id,
            idempotencyKey: `farm:order:${order.id}:fame`,
            metadata: { templateId: order.template_id, dayKey },
          })
        ).balanceAfter;
      }

      const xp = await grantFarmXp(tx, farm.id, order.reward_xp, order.reward_reputation);
      return {
        ok: true,
        orderId: order.id,
        coinEarned: finalRewardCoin,
        fameEarned: order.reward_fame,
        xpEarned: order.reward_xp,
        reputationEarned: order.reward_reputation,
        coinBalance: coinLedger.balanceAfter,
        fameBalance,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'order',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function rerollFarmOrders(ctx: AppContext, userId: string, idempotencyKey: string) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:order:reroll',
    {},
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const { dayKey } = vietnamDayString(ctx.now());
      const rows = await ensureDailyOrders(tx, farm.id, farm.farm_level, dayKey);
      const openOrders = rows.filter((o) => o.status !== 'completed');
      if (openOrders.length === 0) {
        throw badRequest('all_orders_completed', 'Tất cả đơn hàng hôm nay đã hoàn thành!');
      }

      const storedDate = farm.daily_order_reroll_date
        ? typeof farm.daily_order_reroll_date === 'string'
          ? farm.daily_order_reroll_date.slice(0, 10)
          : vietnamDayString(farm.daily_order_reroll_date).dayKey
        : null;
      const usedToday = storedDate === dayKey ? Math.max(0, Number(farm.daily_order_reroll_count ?? 0)) : 0;
      const repPerk = getFarmReputationPerk(farm.farm_reputation);
      const isFree = usedToday < repPerk.freeDailyOrderRerolls;
      const costCoin = isFree ? 0 : FARM_ORDER_REROLL_COST_COIN;

      let coinBalance = 0;
      const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
        userId,
      ]);
      coinBalance = Number(balRes.rows[0]?.coin ?? 0);
      if (costCoin > 0) {
        if (coinBalance < costCoin) {
          throw badRequest('insufficient_funds', `Cần ${costCoin} Xu để đổi mới bảng đơn hàng.`);
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -costCoin,
          reason: 'farm_order_reroll',
          referenceId: `${dayKey}:${usedToday + 1}`,
          idempotencyKey: `farm:order:reroll:${userId}:${idempotencyKey}`,
          metadata: { dayKey, count: usedToday + 1, costCoin },
        });
        coinBalance = ledger.balanceAfter;
      }

      const nextCount = usedToday + 1;
      const completedTemplateIds = new Set(
        rows.filter((o) => o.status === 'completed').map((o) => o.template_id),
      );
      const candidates = generateDailyFarmOrders(
        farm.id,
        `${dayKey}#reroll-${nextCount}`,
        farm.farm_level,
        6,
      ).filter((t) => !completedTemplateIds.has(t.id));
      const fallback = generateDailyFarmOrders(farm.id, `${dayKey}#reroll-${nextCount}`, farm.farm_level, 3);
      const pool = candidates.length >= openOrders.length ? candidates : fallback;

      for (let i = 0; i < openOrders.length; i++) {
        const order = openOrders[i]!;
        const t = pool[i % pool.length]!;
        await tx.query(
          `UPDATE farm_orders
              SET template_id = $2,
                  tier = $3,
                  title = $4,
                  client_name = $5,
                  description = $6,
                  requirements = $7::jsonb,
                  reward_coin = $8,
                  reward_fame = $9,
                  reward_xp = $10,
                  reward_reputation = $11
            WHERE id = $1`,
          [
            order.id,
            t.id,
            t.tier,
            t.title,
            t.clientName,
            t.description,
            JSON.stringify(t.items),
            t.rewardCoin,
            t.rewardFame,
            t.rewardXp,
            t.rewardReputation,
          ],
        );
      }

      await tx.query(
        `UPDATE farms
            SET daily_order_reroll_date = $2::date,
                daily_order_reroll_count = $3,
                updated_at = now()
          WHERE id = $1`,
        [farm.id, dayKey, nextCount],
      );

      const refreshed = await ensureDailyOrders(tx, farm.id, farm.farm_level, dayKey);
      return {
        ok: true,
        rerolledCount: openOrders.length,
        usedFreeReroll: isFree,
        coinSpent: costCoin,
        coinBalance,
        freeOrderRerollsRemaining: Math.max(0, repPerk.freeDailyOrderRerolls - nextCount),
        orders: refreshed.map((o) => {
          const tpl = FARM_ORDER_TEMPLATES.find((t) => t.id === o.template_id);
          return {
            id: o.id,
            templateId: o.template_id,
            tier: o.tier,
            title: o.title,
            clientName: o.client_name,
            description: o.description,
            items: o.requirements,
            bonusPercent: tpl?.bonusPercent ?? 35,
            rewardCoin: o.reward_coin,
            rewardXp: o.reward_xp,
            rewardFame: o.reward_fame,
            rewardReputation: o.reward_reputation,
            completed: o.status === 'completed',
            completedAt: o.completed_at ? o.completed_at.toISOString() : null,
          };
        }),
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'order',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function shipFarmProduce(
  ctx: AppContext,
  userId: string,
  items: Array<{ itemId: string; quantity: number; quality?: CropQuality }>,
  idempotencyKey: string,
) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw badRequest('invalid_shipping_batch', 'Danh sách xuất hàng phải từ 1 đến 50 mặt hàng.');
  }

  const normalized = items.map((entry) => {
    const itemId = normalizeProduceItemId(entry.itemId);
    const quality: CropQuality = entry.quality ?? 'normal';
    if (!Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > MAX_FARM_SHOP_QUANTITY) {
      throw badRequest('invalid_quantity', `Số lượng mỗi dòng phải từ 1 đến ${MAX_FARM_SHOP_QUANTITY}.`);
    }
    if (!isSellableProduce(itemId)) {
      throw badRequest('not_produce', `Mặt hàng ${itemId} không thể gửi qua Thùng Xuất Hàng.`);
    }
    return { itemId, quality, quantity: entry.quantity };
  });

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:shipping:ship',
    { items: normalized },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      const { dayKey } = vietnamDayString(ctx.now());
      let totalCoin = 0;
      let totalItems = 0;

      for (const entry of normalized) {
        const meta = getFarmItemMeta(entry.itemId);
        if (!meta) throw badRequest('unknown_item', `Không tìm thấy thông tin mặt hàng ${entry.itemId}.`);
        await takeFarmItem(tx, farm.id, entry.itemId, entry.quantity, entry.quality);
        const isPondFish = Object.values(POND_FISHES).some((f) => f.harvestItemId === entry.itemId);
        let lineCoin = calculateFarmSellPrice(meta.sellPrice, entry.quantity, entry.quality, farm.farm_level);
        if (isPondFish && facilities.aerator >= 2 && entry.quality === 'gold') {
          lineCoin = Math.round(lineCoin * 1.15);
        }
        if (!Number.isSafeInteger(totalCoin + lineCoin)) {
          throw badRequest('amount_overflow', 'Tổng giá trị đơn vượt giới hạn an toàn.');
        }
        totalCoin += lineCoin;
        totalItems += entry.quantity;
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: totalCoin,
        reason: 'farm_shipping_sell',
        referenceId: dayKey,
        idempotencyKey: `farm:ship:${userId}:${idempotencyKey}`,
        metadata: { itemCount: totalItems, lines: normalized.length },
      });

      const xpEarned = Math.min(60, Math.max(2, Math.floor(totalItems / 2)));
      const xp = await grantFarmXp(tx, farm.id, xpEarned);
      const masteryBonusPct = Math.min(30, (farm.farm_level - 1) * 2);

      await tx.query(
        `INSERT INTO farm_shipping_logs (farm_id, day_key, items, total_items, total_coin, mastery_bonus_pct, xp_earned)
         VALUES ($1, $2::date, $3::jsonb, $4, $5, $6, $7)`,
        [farm.id, dayKey, JSON.stringify(normalized), totalItems, totalCoin, masteryBonusPct, xpEarned],
      );

      return {
        ok: true,
        totalItems,
        coinEarned: totalCoin,
        masteryBonusPct,
        xpEarned,
        coinBalance: ledger.balanceAfter,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'shipping',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function upgradeFarmTool(
  ctx: AppContext,
  userId: string,
  toolId: FarmToolId,
  idempotencyKey: string,
) {
  const tiers = FARM_TOOL_TIERS[toolId];
  if (!tiers) throw badRequest('invalid_tool', 'Công cụ nông trại không hợp lệ.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:upgrade:tool',
    { toolId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const tools = parseTools(farm.tools);
      const currentTier = tools[toolId];
      if (currentTier >= 4) {
        throw badRequest('tool_max_tier', 'Công cụ này đã đạt cấp tối đa.');
      }

      const nextTierDef = tiers.find((t) => t.tier === currentTier + 1);
      if (!nextTierDef) throw badRequest('tool_max_tier', 'Công cụ này đã đạt cấp tối đa.');
      if (farm.farm_level < nextTierDef.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${nextTierDef.requiredFarmLevel} để nâng cấp ${nextTierDef.name}.`,
        );
      }

      // Zero-Dead-Ends: consume matching Bác Sáu shop voucher (tool_hoe / tool_watering_can) if owned for a discount!
      let discountCoin = 0;
      const voucherId =
        toolId === 'hoe' ? 'tool_hoe' : toolId === 'watering_can' ? 'tool_watering_can' : null;
      if (voucherId) {
        const voucherRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, voucherId],
        );
        if (voucherRes.rows[0] && voucherRes.rows[0].quantity >= 1) {
          await takeFarmItem(tx, farm.id, voucherId, 1);
          discountCoin = getFarmItemMeta(voucherId)?.buyPrice ?? 0;
        }
      }

      const finalCost = Math.max(0, nextTierDef.upgradeCostCoin - discountCoin);
      const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
      if (Number(b.rows[0]?.coin ?? 0) < finalCost) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để nâng cấp công cụ.');
      }

      let coinBalance = Number(b.rows[0]?.coin ?? 0);
      if (finalCost > 0) {
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -finalCost,
          reason: 'farm_tool_upgrade',
          referenceId: `${toolId}:t${nextTierDef.tier}`,
          idempotencyKey: `farm:tool:${userId}:${idempotencyKey}`,
          metadata: { toolId, nextTier: nextTierDef.tier, finalCost, discountCoin },
        });
        coinBalance = ledger.balanceAfter;
      }

      const nextTools = { ...tools, [toolId]: nextTierDef.tier };
      if (toolId === 'watering_can') {
        const nextMaxCharges = getWateringCanMaxCharges(nextTierDef.tier);
        await tx.query(
          'UPDATE farms SET tools = $2::jsonb, watering_can_charges = $3, updated_at = now() WHERE id = $1',
          [farm.id, JSON.stringify(nextTools), nextMaxCharges],
        );
      } else {
        await tx.query('UPDATE farms SET tools = $2::jsonb, updated_at = now() WHERE id = $1', [
          farm.id,
          JSON.stringify(nextTools),
        ]);
      }

      const xp = await grantFarmXp(tx, farm.id, 25);
      return {
        ok: true,
        toolId,
        newTier: nextTierDef.tier,
        tools: nextTools,
        discountCoin,
        coinBalance,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'upgrade',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function upgradeFarmFacility(
  ctx: AppContext,
  userId: string,
  facilityId: Exclude<FarmFacilityId, 'silo'>,
  idempotencyKey: string,
) {
  const tiers = FARM_FACILITY_TIERS[facilityId];
  if (!tiers) throw badRequest('invalid_facility', 'Công trình nông trại không hợp lệ.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:upgrade:facility',
    { facilityId },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      const currentLevel = facilities[facilityId];
      const nextTierDef = tiers.find((t) => t.level === currentLevel + 1);
      if (!nextTierDef) {
        throw badRequest('facility_max_level', 'Công trình này đã đạt cấp tối đa.');
      }
      if (farm.farm_level < nextTierDef.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${nextTierDef.requiredFarmLevel} để nâng cấp ${nextTierDef.name}.`,
        );
      }

      const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
      if (Number(b.rows[0]?.coin ?? 0) < nextTierDef.upgradeCostCoin) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để nâng cấp công trình.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -nextTierDef.upgradeCostCoin,
        reason: 'farm_facility_upgrade',
        referenceId: `${facilityId}:lv${nextTierDef.level}`,
        idempotencyKey: `farm:facility:${userId}:${idempotencyKey}`,
        metadata: { facilityId, nextLevel: nextTierDef.level, cost: nextTierDef.upgradeCostCoin },
      });

      const nextFacilities = { ...facilities, [facilityId]: nextTierDef.level };
      const unlockedZones = parseUnlockedZones(farm.unlocked_zones);
      let zonesChanged = false;
      if (facilityId === 'greenhouse' && nextTierDef.level >= 1 && !unlockedZones.includes('greenhouse')) {
        unlockedZones.push('greenhouse');
        zonesChanged = true;
      }

      await tx.query(
        'UPDATE farms SET facilities = $2::jsonb, unlocked_zones = $3, updated_at = now() WHERE id = $1',
        [farm.id, JSON.stringify(nextFacilities), unlockedZones],
      );

      if (facilityId === 'greenhouse' && nextTierDef.level === 1) {
        await tx.query(
          'UPDATE farm_plots SET is_unlocked = true, updated_at = now() WHERE farm_id = $1 AND plot_index = ANY($2::smallint[])',
          [farm.id, [...FARM_ZONE_UNLOCKS.greenhouse.freePlotIndices]],
        );
      }

      const xp = await grantFarmXp(tx, farm.id, 40, 20);
      return {
        ok: true,
        facilityId,
        newLevel: nextTierDef.level,
        facilities: nextFacilities,
        unlockedZones: zonesChanged ? unlockedZones : undefined,
        coinBalance: ledger.balanceAfter,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'upgrade',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}
