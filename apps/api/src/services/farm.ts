import { randomBytes } from 'node:crypto';
import {
  ANIMALS,
  ARTISAN_RECIPES,
  BAC_SAU_SHOP_ITEMS,
  BEEHIVE_CONFIG,
  BEEHIVE_SLOT_COUNT,
  CROPS,
  CROP_QUALITIES,
  DAILY_MARKET_CONTRACTS,
  FARM_COOP_WATER_FAME,
  FARM_ORDER_TEMPLATES,
  FARM_TOOL_TIERS,
  FARM_XP_REWARDS,
  FARM_ZONE_UNLOCKS,
  FERTILIZER_DEFS,
  MAX_FARM_SHOP_QUANTITY,
  MAX_WAREHOUSE_CAPACITY,
  ORCHARD_SLOT_COUNT,
  ORCHARD_TREES,
  POND_FISHES,
  TOTAL_FARM_PLOTS,
  WAREHOUSE_UPGRADE_TIERS,
  calculateFarmSellPrice,
  calculateHelperCatchUpPlan,
  getBeehiveProgress,
  getCropGrowthStage,
  getFarmItemMeta,
  getFarmLevelProgress,
  getFloatingMarketSummary,
  getOrchardTreeProgress,
  getPlotUnlockPrice,
  getPlotZoneId,
  isFarmShopBuyableItem,
  isPlotMoist,
  isValleySubZone,
  rollCropQuality,
  vietnamDayString,
  type AnimalType,
  type ArtisanRecipeId,
  type ArtisanStationId,
  type CropGrowthStage,
  type CropId,
  type CropQuality,
  type FarmArtisanJobState,
  type FarmBeehiveState,
  type FarmOrchardSlotState,
  type FarmSnapshot,
  type FertilizerType,
  type OrchardTreeSpecies,
  type PondFishSpecies,
} from '@cozy/game-data';
import { hashPassword, verifyPassword } from '../auth.js';
import type { AppContext } from '../context.js';
import type { Tx } from '../db.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../errors.js';
import { postLedger } from '../ledger.js';
import { gameplayAction } from './gameplay-actions.js';
import {
  accessVersionToNumber,
  awardCoopFame,
  buildWarehouseItemsView,
  computeEffectiveSprinklerMap,
  computePlotView,
  computePondFishView,
  countApiarySynergyPlots,
  ensureDailyOrders,
  ensureFarmTractor,
  farmIdempotentMutation,
  farmMutation,
  formatHelperLog,
  formatHelperState,
  formatTractorState,
  getAnimalFeedIntervalMs,
  getFarmScarecrowQualityBonusPct,
  getOrCreateFarm,
  getRemainingCoopFame,
  getWateringCanMoistureSec,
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
  siloLevelForCapacity,
  takeFarmItem,
  type FarmAnimalRow,
  type FarmArtisanJobRow,
  type FarmHelperLogRow,
  type FarmHelperRow,
  type FarmOrchardRow,
  type FarmPlotRow,
  type FarmPondFishRow,
  type FarmRecord,
  type FarmTractorRow,
  type FarmWarehouseItemRow,
} from './farm-core.js';
import {
  assertHousingCapacityTx,
  buyAnimalDirect,
  cancelArtisanJob,
  collectAnimalProduce,
  collectAnimalProduceTx,
  collectArtisanJob,
  feedPondFish,
  feedPondFishTx,
  fulfillFarmOrder,
  getDailyFarmOrders,
  harvestOrchardOrBeehive,
  harvestPondFish,
  harvestPondFishTx,
  installSprinkler,
  petAnimal,
  plantOrchardOrBeehive,
  shipFarmProduce,
  startArtisanJob,
  unlockFarmZone,
  upgradeFarmFacility,
  upgradeFarmTool,
  zoneForAnimalType,
} from './farm-expansion.js';

export { unlockTractor, upgradeTractor, refuelTractor, sweepTractor } from './farm-tractor.js';
export {
  hireFarmHelper,
  renewFarmHelper,
  upgradeFarmHelper,
  assignFarmHelper,
  syncFarmHelpers,
} from './farm-helpers.js';
export {
  getFloatingMarketState,
  sellFloatingMarketProduce,
  buyFloatingMarketSupply,
  fulfillFloatingMarketShipOrder,
} from './farm-market.js';

export {
  getOrCreateFarm,
  putFarmItem,
  requireFarmAccess,
  takeFarmItem,
  type FarmAnimalRow,
  type FarmPlotRow,
  type FarmPondFishRow,
  type FarmRecord,
  type FarmWarehouseItemRow,
  buyAnimalDirect,
  cancelArtisanJob,
  collectAnimalProduce,
  collectArtisanJob,
  feedPondFish,
  fulfillFarmOrder,
  getDailyFarmOrders,
  harvestOrchardOrBeehive,
  harvestPondFish,
  installSprinkler,
  petAnimal,
  plantOrchardOrBeehive,
  shipFarmProduce,
  startArtisanJob,
  unlockFarmZone,
  upgradeFarmFacility,
  upgradeFarmTool,
};

export function computeCropStage(
  cropId: string | null,
  plantedAt: Date | null,
  isFertilized: boolean,
  currentTimeMs: number,
): CropGrowthStage {
  if (!cropId || !plantedAt) return 'empty';
  const def = CROPS[cropId as CropId];
  if (!def) return 'empty';
  return getCropGrowthStage(plantedAt, def, isFertilized, currentTimeMs);
}

export function computePondFishWeight(
  fish: FarmPondFishRow,
  currentTimeMs: number,
  aeratorLevel = 0,
): { weightKg: number; stage: string } {
  const view = computePondFishView(fish, aeratorLevel, currentTimeMs);
  return { weightKg: view.weightKg, stage: view.stage };
}

function resolvePlotTargets(
  plotIndex: number | undefined,
  plotIndices: number[] | undefined,
  maxCount: number,
): number[] {
  const raw =
    plotIndices && plotIndices.length > 0 ? plotIndices : plotIndex !== undefined ? [plotIndex] : [];
  const unique: number[] = [];
  const seen = new Set<number>();
  for (const idx of raw) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= TOTAL_FARM_PLOTS) {
      throw badRequest('invalid_plot_index', `Ô đất phải nằm trong 0..${TOTAL_FARM_PLOTS - 1}.`);
    }
    if (!seen.has(idx)) {
      seen.add(idx);
      unique.push(idx);
    }
  }
  if (unique.length === 0) {
    throw badRequest('invalid_plot_index', 'Thiếu chỉ số ô đất.');
  }
  if (unique.length > maxCount) {
    throw badRequest('aoe_limit_exceeded', `Công cụ hiện tại chỉ tác động tối đa ${maxCount} ô mỗi lượt.`);
  }
  return unique;
}

export async function getFarmFullState(
  ctx: AppContext,
  ownerId: string,
  viewerId: string = ownerId,
): Promise<FarmSnapshot & { discoveredItems: string[] }> {
  const farm = await getOrCreateFarm(ctx.db, ownerId);
  const now = ctx.now();
  const nowMs = now.getTime();
  const { dayKey } = vietnamDayString(now);
  const isOwner = viewerId === ownerId;

  const [
    ownerProfileRes,
    plotsRes,
    animalsRes,
    warehouseRes,
    pondRes,
    orchardRes,
    artisanRes,
    ordersRows,
    completedContractsRes,
    weatherBuff,
    dailyCoopFameRemaining,
    tractorRow,
    helpersRes,
    helperLogsRes,
  ] = await Promise.all([
    ctx.db.query<{ display_name: string }>('SELECT display_name FROM profiles WHERE user_id = $1', [ownerId]),
    ctx.db.query<FarmPlotRow>('SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC', [
      farm.id,
    ]),
    ctx.db.query<FarmAnimalRow>('SELECT * FROM farm_animals WHERE farm_id = $1 ORDER BY created_at ASC', [
      farm.id,
    ]),
    ctx.db.query<FarmWarehouseItemRow>(
      'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 ORDER BY created_at ASC',
      [farm.id],
    ),
    ctx.db.query<FarmPondFishRow>(
      'SELECT * FROM farm_pond_fishes WHERE farm_id = $1 ORDER BY stocked_at ASC',
      [farm.id],
    ),
    ctx.db.query<FarmOrchardRow>(
      'SELECT * FROM farm_orchard_trees WHERE farm_id = $1 ORDER BY kind ASC, slot_index ASC',
      [farm.id],
    ),
    ctx.db.query<FarmArtisanJobRow>(
      `SELECT * FROM farm_artisan_jobs
        WHERE farm_id = $1 AND status = 'processing'
        ORDER BY started_at ASC`,
      [farm.id],
    ),
    ensureDailyOrders(ctx.db, farm.id, farm.farm_level, dayKey),
    ctx.db.query<{ contract_id: string }>(
      'SELECT contract_id FROM farm_contract_completions WHERE farm_id = $1 AND day = $2::date',
      [farm.id, dayKey],
    ),
    resolveFarmWeatherBuff(ctx),
    getRemainingCoopFame(ctx.db, viewerId, now),
    ensureFarmTractor(ctx.db, farm.id),
    ctx.db.query<FarmHelperRow>('SELECT * FROM farm_helpers WHERE farm_id = $1 ORDER BY hired_at ASC', [
      farm.id,
    ]),
    isOwner
      ? ctx.db.query<FarmHelperLogRow>(
          'SELECT * FROM farm_helper_logs WHERE farm_id = $1 ORDER BY created_at DESC LIMIT 50',
          [farm.id],
        )
      : Promise.resolve({ rows: [] as FarmHelperLogRow[] }),
  ]);

  const tools = parseTools(farm.tools);
  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const unlockedZones = parseUnlockedZones(farm.unlocked_zones);
  const levelProgress = getFarmLevelProgress(farm.farm_xp);
  const effectiveLevel = Math.max(farm.farm_level, levelProgress.level);

  const sprinklerMap = computeEffectiveSprinklerMap(plotsRes.rows);
  const computedPlots = plotsRes.rows.map((p) =>
    computePlotView(p, sprinklerMap.get(p.plot_index) ?? 0, tools, facilities, weatherBuff, nowMs),
  );
  const plots = computedPlots.map((c) => c.dto);

  const animals = animalsRes.rows.map((a) => {
    const def = Object.values(ANIMALS).find((d) => d.type === a.animal_type);
    const intervalMs = getAnimalFeedIntervalMs(a.animal_type, facilities);
    const petCooldownMs = (def?.petCooldownSec ?? 180) * 1000;
    const isFedPendingYield = Boolean(a.fed_at && (!a.last_yield_at || a.last_yield_at < a.fed_at));
    const yieldReady = Boolean(isFedPendingYield && a.fed_at && nowMs - a.fed_at.getTime() >= intervalMs);
    const isHungry = !isFedPendingYield;
    const canPet = !a.petted_at || nowMs - a.petted_at.getTime() >= petCooldownMs;
    const nextYieldAt =
      isFedPendingYield && a.fed_at ? new Date(a.fed_at.getTime() + intervalMs).toISOString() : null;

    return {
      id: a.id,
      animalType: a.animal_type as AnimalType,
      type: a.animal_type, // legacy alias
      facility: def?.facility ?? 'poultry_coop',
      name: a.name,
      fedAt: a.fed_at ? a.fed_at.toISOString() : null,
      pettedAt: a.petted_at ? a.petted_at.toISOString() : null,
      happiness: a.happiness,
      affectionXp: a.affection_xp ?? 0,
      lastYieldAt: a.last_yield_at ? a.last_yield_at.toISOString() : null,
      isHungry,
      canPet,
      yieldReady,
      nextYieldAt,
    };
  });

  const pondFishes = pondRes.rows.map((f) => {
    const computed = computePondFishView(f, facilities.aerator, nowMs);
    return {
      id: f.id,
      species: f.fish_species as PondFishSpecies,
      stockedAt: f.stocked_at.toISOString(),
      fedAt: f.fed_at ? f.fed_at.toISOString() : null,
      currentWeightKg: computed.weightKg,
      weightKg: computed.weightKg, // legacy alias
      growthStage: computed.stage,
      stage: computed.stage, // legacy alias
      progressPct: computed.progressPct,
      readyToHarvest: computed.readyToHarvest,
      estimatedValueCoin: computed.estimatedValueCoin,
    };
  });

  const orchardBySlot = new Map<number, FarmOrchardRow>();
  const beehiveBySlot = new Map<number, FarmOrchardRow>();
  for (const row of orchardRes.rows) {
    if (row.kind === 'orchard_tree') orchardBySlot.set(row.slot_index, row);
    else if (row.kind === 'beehive') beehiveBySlot.set(row.slot_index, row);
  }

  const orchard: FarmOrchardSlotState[] = Array.from({ length: ORCHARD_SLOT_COUNT }, (_, slotIndex) => {
    const row = orchardBySlot.get(slotIndex);
    if (!row) {
      return {
        slotIndex,
        species: null,
        plantedAt: null,
        lastHarvestAt: null,
        stage: 'empty',
        progressPct: 0,
        readyToHarvest: false,
        nextHarvestAt: null,
      };
    }
    const species = row.species_id as OrchardTreeSpecies;
    const treeDef = ORCHARD_TREES[species];
    if (!treeDef) {
      return {
        slotIndex,
        species: null,
        plantedAt: null,
        lastHarvestAt: null,
        stage: 'empty',
        progressPct: 0,
        readyToHarvest: false,
        nextHarvestAt: null,
      };
    }
    const prog = getOrchardTreeProgress(row.planted_at, row.last_harvest_at, treeDef, nowMs);
    return {
      slotIndex,
      species,
      plantedAt: row.planted_at.toISOString(),
      lastHarvestAt: row.last_harvest_at ? row.last_harvest_at.toISOString() : null,
      stage: prog.stage,
      progressPct: prog.progressPct,
      readyToHarvest: prog.readyToHarvest,
      nextHarvestAt: new Date(prog.nextHarvestAtMs).toISOString(),
    };
  });

  const synergyPlots = countApiarySynergyPlots(computedPlots);
  const beehives: FarmBeehiveState[] = Array.from({ length: BEEHIVE_SLOT_COUNT }, (_, slotIndex) => {
    const row = beehiveBySlot.get(slotIndex);
    if (!row) {
      return {
        slotIndex,
        installed: false,
        installedAt: null,
        lastHarvestAt: null,
        synergyActive: synergyPlots >= BEEHIVE_CONFIG.synergyMinBloomingPlots,
        outputItemId:
          synergyPlots >= BEEHIVE_CONFIG.synergyMinBloomingPlots
            ? BEEHIVE_CONFIG.royalYieldItemId
            : BEEHIVE_CONFIG.baseYieldItemId,
        progressPct: 0,
        readyToHarvest: false,
        nextHarvestAt: null,
      };
    }
    const prog = getBeehiveProgress(row.planted_at, row.last_harvest_at, synergyPlots, nowMs);
    return {
      slotIndex,
      installed: true,
      installedAt: row.planted_at.toISOString(),
      lastHarvestAt: row.last_harvest_at ? row.last_harvest_at.toISOString() : null,
      synergyActive: prog.synergyActive,
      outputItemId: prog.outputItemId,
      progressPct: prog.progressPct,
      readyToHarvest: prog.readyToHarvest,
      nextHarvestAt: new Date(prog.nextHarvestAtMs).toISOString(),
    };
  });

  const artisanJobs: FarmArtisanJobState[] = artisanRes.rows.map((job) => {
    const totalMs = Math.max(1000, job.ready_at.getTime() - job.started_at.getTime());
    const elapsedMs = Math.max(0, nowMs - job.started_at.getTime());
    const ready = nowMs >= job.ready_at.getTime();
    return {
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
      status: ready ? 'ready' : 'processing',
      progressPct: ready ? 100 : Math.min(99, Math.floor((elapsedMs / totalMs) * 100)),
    };
  });

  const orders = ordersRows.map((o) => {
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
  });

  const warehouseView = isOwner ? buildWarehouseItemsView(warehouseRes.rows) : { items: [], used: 0 };
  const nextSiloTier = WAREHOUSE_UPGRADE_TIERS.find((t) => t.capacity > farm.warehouse_capacity) ?? null;

  const tractor = formatTractorState(tractorRow as FarmTractorRow);
  const helpers = helpersRes.rows.map((h) => formatHelperState(h, nowMs));
  const helperLogs = isOwner ? helperLogsRes.rows.map((l) => formatHelperLog(l)) : [];
  const pendingHelperCycles = isOwner
    ? helpers.reduce((sum, h) => {
        const plan = calculateHelperCatchUpPlan({
          helperId: h.helperId,
          tier: h.tier,
          isActive: h.isActive,
          energy: h.energy,
          contractExpiresAtMs: Date.parse(h.contractExpiresAt),
          lastRunAtMs: Date.parse(h.lastRunAt),
          nowMs,
        });
        return sum + plan.executableCycles;
      }, 0)
    : 0;
  const floatingMarket = getFloatingMarketSummary(now);

  return {
    isOwner,
    farm: {
      id: farm.id,
      ownerId: farm.user_id,
      ownerName: ownerProfileRes.rows[0]?.display_name,
      isPublic: farm.is_public,
      hasPassword: Boolean(farm.password_hash),
      accessVersion: accessVersionToNumber(farm.access_version),
      warehouseCapacity: farm.warehouse_capacity,
      level: effectiveLevel,
      xp: farm.farm_xp,
      currentLevelXp: levelProgress.currentLevelXp,
      xpToNext: levelProgress.xpToNext,
      title: levelProgress.title,
      sellBonusPct: levelProgress.sellBonusPct,
      reputation: farm.farm_reputation ?? 0,
      unlockedZones,
      tools,
      facilities,
    },
    plots,
    animals,
    pondFishes,
    orchard,
    beehives,
    artisanJobs,
    orders,
    warehouse: {
      used: warehouseView.used,
      capacity: farm.warehouse_capacity,
      nextUpgradeCost: nextSiloTier?.upgradeCostCoin ?? null,
      nextUpgradeCapacity: nextSiloTier?.capacity ?? null,
      items: warehouseView.items,
    },
    todayContracts: DAILY_MARKET_CONTRACTS,
    completedContracts: completedContractsRes.rows.map((r) => r.contract_id),
    weatherBuff,
    dailyCoopFameRemaining,
    tractor,
    helpers,
    helperLogs,
    pendingHelperCycles,
    floatingMarket,
    discoveredItems: Array.isArray(farm.discovered_items) ? farm.discovered_items : [],
  };
}

async function unlockPlotLocked(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  plotIndex: number,
  idempotencyKey?: string,
) {
  if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= TOTAL_FARM_PLOTS) {
    throw badRequest('invalid_plot_index', `Plot index must be between 0 and ${TOTAL_FARM_PLOTS - 1}.`);
  }

  const ledgerKey = idempotencyKey ? `farm:unlock:${userId}:${idempotencyKey}` : undefined;

  const replay = async () => {
    if (!ledgerKey) return null;
    const existing = await tx.query<{ balance_after: number; metadata: Record<string, unknown> | null }>(
      'SELECT balance_after, metadata FROM ledger_entries WHERE idempotency_key = $1 AND user_id = $2',
      [ledgerKey, userId],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].metadata?.plotIndex !== plotIndex) {
        throw badRequest('idempotency_conflict', 'Idempotency key reused with different plot index.');
      }
      return { ok: true, plotIndex, coinBalance: existing.rows[0].balance_after };
    }
    return null;
  };

  const prior = await replay();
  if (prior) return prior;

  const farm = await getOrCreateFarm(tx, userId);
  const zoneId = getPlotZoneId(plotIndex);
  const unlockedZones = parseUnlockedZones(farm.unlocked_zones);
  if (!unlockedZones.includes(zoneId)) {
    throw badRequest(
      'zone_locked',
      `Hãy mở khóa khu vực ${FARM_ZONE_UNLOCKS[zoneId].label} trước khi khai hoang ô đất này.`,
    );
  }

  const plotRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = $2 FOR UPDATE',
    [farm.id, plotIndex],
  );
  const plot = plotRes.rows[0];
  if (!plot) throw notFound('Plot not found');
  if (plot.is_unlocked) throw badRequest('already_unlocked', 'This plot is already unlocked.');

  const unlockCost = getPlotUnlockPrice(plotIndex);

  try {
    let newBal = 0;
    if (unlockCost > 0) {
      const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
      const currentCoin = Number(b.rows[0]?.coin ?? 0);
      if (currentCoin < unlockCost) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để mở ô đất.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -unlockCost,
        reason: 'farm_plot_unlock',
        referenceId: String(plotIndex),
        idempotencyKey: ledgerKey,
        metadata: { plotIndex, unlockCost },
      });
      newBal = ledger.balanceAfter;
    } else {
      const b = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
      newBal = Number(b.rows[0]?.coin ?? 0);
    }

    await tx.query(
      'UPDATE farm_plots SET is_unlocked = true, updated_at = now() WHERE farm_id = $1 AND plot_index = $2',
      [farm.id, plotIndex],
    );

    return { ok: true, plotIndex, coinBalance: newBal };
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      const again = await replay();
      if (again) return again;
    }
    throw err;
  }
}

export async function tillPlots(
  ctx: AppContext,
  userId: string,
  params: { plotIndex?: number; plotIndices?: number[] },
  idempotencyKey?: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:plots:till',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const tools = parseTools(farm.tools);
      const hoeDef = FARM_TOOL_TIERS.hoe.find((t) => t.tier === tools.hoe) ?? FARM_TOOL_TIERS.hoe[0]!;
      const targets = resolvePlotTargets(params.plotIndex, params.plotIndices, hoeDef.aoePlots);

      const plotsRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
        [farm.id, targets],
      );
      const byIndex = new Map(plotsRes.rows.map((p) => [p.plot_index, p]));
      const newlyTilled: number[] = [];

      for (const idx of targets) {
        const plot = byIndex.get(idx);
        if (!plot) throw notFound('Plot not found');
        if (!plot.is_unlocked) throw badRequest('plot_locked', 'Không thể xới ô đất chưa mở khóa.');
        if (plot.crop_id) throw badRequest('plot_occupied', 'Ô đất đang có cây trồng.');
        if (!plot.is_tilled) newlyTilled.push(idx);
      }

      if (newlyTilled.length > 0) {
        await tx.query(
          'UPDATE farm_plots SET is_tilled = true, updated_at = now() WHERE farm_id = $1 AND plot_index = ANY($2::smallint[])',
          [farm.id, newlyTilled],
        );
      }

      const xpPerPlot = FARM_XP_REWARDS.till + (hoeDef.extraTillXp ?? 0);
      const xpEarned = newlyTilled.length * xpPerPlot;
      const xp = await grantFarmXp(tx, farm.id, xpEarned);

      return {
        ok: true,
        plotIndices: targets,
        newlyTilled,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'plot',
    plotIndices: result.plotIndices,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function fertilizePlots(
  ctx: AppContext,
  userId: string,
  params: { plotIndex?: number; plotIndices?: number[]; fertilizerType: FertilizerType },
  idempotencyKey?: string,
) {
  const fertDef = FERTILIZER_DEFS[params.fertilizerType];
  if (!fertDef) throw badRequest('invalid_fertilizer', 'Loại phân bón không hợp lệ.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:plots:fertilize',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const targets = resolvePlotTargets(params.plotIndex, params.plotIndices, 9);
      const plotsRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
        [farm.id, targets],
      );
      const byIndex = new Map(plotsRes.rows.map((p) => [p.plot_index, p]));
      const weatherBuff = await resolveFarmWeatherBuff(ctx);
      const allPlotsRes = await tx.query<FarmPlotRow>('SELECT * FROM farm_plots WHERE farm_id = $1', [
        farm.id,
      ]);
      const sprinklerMap = computeEffectiveSprinklerMap(allPlotsRes.rows);
      const tools = parseTools(farm.tools);
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      const nowMs = ctx.now().getTime();

      for (const idx of targets) {
        const plot = byIndex.get(idx);
        if (!plot) throw notFound('Plot not found');
        if (!plot.is_unlocked) throw badRequest('plot_locked', 'Không thể bón phân cho ô đất bị khóa.');
        if (plot.is_fertilized || plot.fertilizer_type) {
          throw badRequest('already_fertilized', 'Ô đất này đã được bón phân.');
        }
        if (plot.crop_id) {
          const view = computePlotView(
            plot,
            sprinklerMap.get(idx) ?? 0,
            tools,
            facilities,
            weatherBuff,
            nowMs,
          );
          if (view.dto.growthStage === 'mature') {
            throw badRequest('crop_already_mature', 'Cây đã chín, không cần bón phân nữa.');
          }
        }
      }

      await takeFarmItem(tx, farm.id, fertDef.itemId, targets.length);
      await tx.query(
        `UPDATE farm_plots
            SET is_fertilized = true,
                fertilizer_type = $3,
                is_tilled = true,
                updated_at = now()
          WHERE farm_id = $1 AND plot_index = ANY($2::smallint[])`,
        [farm.id, targets, fertDef.type],
      );

      const xpEarned = FARM_XP_REWARDS.fertilize * targets.length;
      const xp = await grantFarmXp(tx, farm.id, xpEarned);

      return {
        ok: true,
        plotIndices: targets,
        fertilizerType: fertDef.type,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'plot',
    plotIndices: result.plotIndices,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

async function plantSeedLocked(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  params: {
    plotIndex?: number;
    plotIndices?: number[];
    seedItemId: string;
    useFertilizer?: boolean;
    fertilizerType?: FertilizerType;
    targetFarmOwnerId?: string;
  },
) {
  if (params.targetFarmOwnerId && params.targetFarmOwnerId !== userId) {
    throw forbidden('Guests cannot plant seeds on this farm.');
  }

  const cropEntry = Object.values(CROPS).find((c) => c.seedItemId === params.seedItemId);
  if (!cropEntry) throw badRequest('invalid_seed', 'Unknown seed item ID.');

  const farm = await getOrCreateFarm(tx, userId);
  if (farm.farm_level < cropEntry.unlockLevel) {
    throw badRequest(
      'farm_level_required',
      `Cần Nông Trại cấp ${cropEntry.unlockLevel} để trồng ${cropEntry.name}.`,
    );
  }

  const targets = resolvePlotTargets(params.plotIndex, params.plotIndices, 9);
  const plotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
    [farm.id, targets],
  );
  const byIndex = new Map(plotsRes.rows.map((p) => [p.plot_index, p]));

  for (const idx of targets) {
    const plot = byIndex.get(idx);
    if (!plot) throw notFound('Plot not found');
    if (!plot.is_unlocked) throw badRequest('plot_locked', 'Cannot plant on a locked plot.');
    if (plot.crop_id) throw badRequest('plot_occupied', 'This plot already has a crop growing.');
    if (cropEntry.greenhouseOnly && getPlotZoneId(idx) !== 'greenhouse') {
      throw badRequest('greenhouse_only', `${cropEntry.name} chỉ có thể trồng trong Nhà Kính Bốn Mùa!`);
    }
    if (cropEntry.valleyOnly && !isValleySubZone(getPlotZoneId(idx))) {
      throw badRequest('valley_only', `${cropEntry.name} chỉ có thể trồng trên Đồi Thung Lũng Hoa!`);
    }
  }

  // Deduct seeds from warehouse
  const seedInv = await tx.query<FarmWarehouseItemRow>(
    'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
    [farm.id, params.seedItemId],
  );
  if (!seedInv.rows[0] || seedInv.rows[0].quantity < targets.length) {
    throw badRequest('insufficient_seeds', 'You do not have enough seeds in your farm warehouse.');
  }
  await takeFarmItem(tx, farm.id, params.seedItemId, targets.length);

  // Determine fertilizer application
  let appliedFertType: FertilizerType | null = null;
  if (params.fertilizerType) {
    const fertDef = FERTILIZER_DEFS[params.fertilizerType];
    if (!fertDef) throw badRequest('invalid_fertilizer', 'Loại phân bón không hợp lệ.');
    await takeFarmItem(tx, farm.id, fertDef.itemId, targets.length);
    appliedFertType = fertDef.type;
  } else if (params.useFertilizer) {
    const fert = await tx.query<FarmWarehouseItemRow>(
      'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
      [farm.id, 'fertilizer_bio'],
    );
    if (fert.rows[0] && fert.rows[0].quantity >= targets.length) {
      await takeFarmItem(tx, farm.id, 'fertilizer_bio', targets.length);
      appliedFertType = 'bio';
    }
  }

  const now = ctx.now();
  const plantedPlots: Array<{
    plotIndex: number;
    cropId: string;
    stage: CropGrowthStage;
    isFertilized: boolean;
    fertilizerType: FertilizerType | null;
  }> = [];

  for (const idx of targets) {
    const plot = byIndex.get(idx)!;
    const effectiveFert: FertilizerType | null =
      appliedFertType ??
      (plot.fertilizer_type === 'bio' || plot.fertilizer_type === 'worm' || plot.fertilizer_type === 'golden'
        ? plot.fertilizer_type
        : plot.is_fertilized
          ? 'bio'
          : null);
    const isFert = effectiveFert !== null;

    await tx.query(
      `UPDATE farm_plots
          SET crop_id = $1,
              planted_at = $2,
              is_fertilized = $3,
              fertilizer_type = $4,
              growth_stage = 'seed',
              is_tilled = true,
              updated_at = $2
        WHERE farm_id = $5 AND plot_index = $6`,
      [cropEntry.id, now, isFert, effectiveFert, farm.id, idx],
    );
    plantedPlots.push({
      plotIndex: idx,
      cropId: cropEntry.id,
      stage: 'seed',
      isFertilized: isFert,
      fertilizerType: effectiveFert,
    });
  }

  const xpEarned = FARM_XP_REWARDS.plant * targets.length;
  const xp = await grantFarmXp(tx, farm.id, xpEarned);

  return {
    ok: true,
    plot: plantedPlots[0]!,
    plots: plantedPlots,
    xpEarned,
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

async function waterPlotLocked(
  ctx: AppContext,
  tx: Tx,
  visitorId: string,
  params: { plotIndex?: number; plotIndices?: number[]; farmOwnerId?: string },
) {
  const targetOwnerId = params.farmOwnerId ?? visitorId;
  const isGuest = targetOwnerId !== visitorId;
  if (isGuest) await requireFarmAccess(ctx, visitorId, targetOwnerId);

  const farm = await getOrCreateFarm(tx, targetOwnerId);
  const tools = parseTools(farm.tools);
  const canDef =
    FARM_TOOL_TIERS.watering_can.find((t) => t.tier === tools.watering_can) ??
    FARM_TOOL_TIERS.watering_can[0]!;
  const maxReach = isGuest ? 3 : canDef.aoePlots;
  const targets = resolvePlotTargets(params.plotIndex, params.plotIndices, maxReach);

  const allPlotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC',
    [farm.id],
  );
  const sprinklerMap = computeEffectiveSprinklerMap(allPlotsRes.rows);

  const plotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
    [farm.id, targets],
  );
  const byIndex = new Map(plotsRes.rows.map((p) => [p.plot_index, p]));
  const moistureSec = getWateringCanMoistureSec(tools);
  const now = ctx.now();
  const nowMs = now.getTime();
  const wateredIndices: number[] = [];
  let totalFameAwarded = 0;
  let remainingCoopFame: number | undefined;

  for (const idx of targets) {
    const plot = byIndex.get(idx);
    if (!plot) throw notFound('Plot not found');
    if (!plot.is_unlocked) throw badRequest('plot_locked', 'Cannot water locked plot');

    const zoneDef = FARM_ZONE_UNLOCKS[getPlotZoneId(idx)];
    const hasAutoWater = zoneDef.autoMoisture || (sprinklerMap.get(idx) ?? 0) > 0;
    const alreadyMoist = hasAutoWater || isPlotMoist(plot.watered_at, nowMs, moistureSec);

    if (isGuest && !plot.crop_id) {
      if (targets.length === 1) throw badRequest('water_not_needed', 'Ô đất chưa có cây để tưới giúp.');
      continue;
    }
    if (alreadyMoist) {
      if (targets.length === 1) throw badRequest('water_not_needed', 'Ô đất đã đủ độ ẩm.');
      continue;
    }

    await tx.query(
      `UPDATE farm_plots
          SET watered_at = $1,
              is_tilled = true,
              last_watered_by = $2,
              updated_at = $1
        WHERE farm_id = $3 AND plot_index = $4`,
      [now, visitorId, farm.id, idx],
    );
    wateredIndices.push(idx);

    if (isGuest && plot.crop_id && plot.planted_at) {
      const coop = await awardCoopFame(
        tx,
        ctx,
        visitorId,
        FARM_COOP_WATER_FAME,
        'farm_help',
        `farm:help:${plot.id}:${plot.planted_at.toISOString()}`,
      );
      totalFameAwarded += coop.fameAwarded;
      remainingCoopFame = coop.remaining;
    }
  }

  if (wateredIndices.length === 0) {
    throw badRequest('water_not_needed', 'Các ô đất được chọn đều đã đủ độ ẩm hoặc chưa có cây.');
  }

  let xpEarned = 0;
  let level = farm.farm_level;
  let leveledUp = false;
  if (!isGuest) {
    xpEarned = FARM_XP_REWARDS.water * wateredIndices.length;
    const xp = await grantFarmXp(tx, farm.id, xpEarned);
    level = xp.level;
    leveledUp = xp.leveledUp;
  }

  return {
    ok: true,
    wateredAt: now.toISOString(),
    plotIndices: wateredIndices,
    isGuestHelper: isGuest,
    fameAwarded: totalFameAwarded,
    dailyCoopFameRemaining: remainingCoopFame,
    xpEarned,
    level,
    leveledUp,
  };
}

async function harvestPlotLocked(
  ctx: AppContext,
  tx: Tx,
  callerId: string,
  params: { plotIndex?: number; plotIndices?: number[]; farmOwnerId?: string },
) {
  if (params.farmOwnerId && params.farmOwnerId !== callerId) {
    throw forbidden('Guests cannot harvest crops from other players.');
  }

  const farm = await getOrCreateFarm(tx, callerId);
  const tools = parseTools(farm.tools);
  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const scytheDef = FARM_TOOL_TIERS.scythe.find((t) => t.tier === tools.scythe) ?? FARM_TOOL_TIERS.scythe[0]!;
  const targets = resolvePlotTargets(params.plotIndex, params.plotIndices, scytheDef.aoePlots);

  const weatherBuff = await resolveFarmWeatherBuff(ctx);
  const allPlotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC',
    [farm.id],
  );
  const sprinklerMap = computeEffectiveSprinklerMap(allPlotsRes.rows);

  const plotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
    [farm.id, targets],
  );
  const byIndex = new Map(plotsRes.rows.map((p) => [p.plot_index, p]));
  const nowMs = ctx.now().getTime();
  const scarecrowQualityBonusPct = await getFarmScarecrowQualityBonusPct(tx, farm.id, nowMs);

  const readyItems: Array<{
    plotIndex: number;
    harvestedItem: string;
    quantity: number;
    quality: CropQuality;
    xpEarned: number;
  }> = [];

  let totalYieldToStore = 0;

  for (const idx of targets) {
    const plot = byIndex.get(idx);
    if (!plot) throw notFound('Plot not found');
    if (!plot.crop_id) {
      if (targets.length === 1) throw badRequest('plot_empty', 'Plot is empty.');
      continue;
    }

    const view = computePlotView(plot, sprinklerMap.get(idx) ?? 0, tools, facilities, weatherBuff, nowMs);
    if (view.dto.growthStage !== 'mature') {
      if (targets.length === 1) throw badRequest('crop_not_mature', 'Crop is not mature yet.');
      continue;
    }

    const cropDef = CROPS[plot.crop_id as CropId];
    if (!cropDef) throw notFound('Unknown crop on plot.');

    const zoneDef = FARM_ZONE_UNLOCKS[view.dto.zoneId];
    const fertType = view.dto.fertilizerType;
    const wasMoist = view.isMoist || Boolean(plot.watered_at);

    // Unwatered & unfertilized base plots return deterministic baseYieldMin; watered/fertilized unlock bonus yield.
    let yieldQty = Math.max(1, cropDef.baseYieldMin);
    if (wasMoist && cropDef.baseYieldMax > cropDef.baseYieldMin) {
      const span = cropDef.baseYieldMax - cropDef.baseYieldMin;
      yieldQty = cropDef.baseYieldMin + Math.floor(ctx.rng() * (span + 1));
    }
    if (fertType === 'worm') {
      yieldQty = Math.max(yieldQty + 1, Math.round(yieldQty * FERTILIZER_DEFS.worm.yieldMultiplier));
    } else if (fertType === 'golden') {
      yieldQty = Math.max(yieldQty, Math.round(yieldQty * FERTILIZER_DEFS.golden.yieldMultiplier));
    }
    if (zoneDef.yieldBonusChance > 0 && ctx.rng() < zoneDef.yieldBonusChance) {
      yieldQty += 1;
    }
    if ((scytheDef.doubleHarvestChance ?? 0) > 0 && ctx.rng() < (scytheDef.doubleHarvestChance ?? 0)) {
      yieldQty *= 2;
    }

    const quality = rollCropQuality(ctx.rng, {
      isMoist: wasMoist,
      fertilizerType: fertType,
      farmLevel: farm.farm_level,
      zoneQualityBonusPct: view.zoneQualityBonusPct,
      sprinklerTier: view.effectiveSprinklerTier,
      scarecrowQualityBonusPct,
    });

    const xpEarned = cropDef.harvestXp + CROP_QUALITIES[quality].xpBonus;
    readyItems.push({
      plotIndex: idx,
      harvestedItem: cropDef.harvestItemId,
      quantity: yieldQty,
      quality,
      xpEarned,
    });
    totalYieldToStore += yieldQty;
  }

  if (readyItems.length === 0) {
    throw badRequest('crop_not_mature', 'Không có cây trồng chín nào để thu hoạch.');
  }

  // Verify warehouse capacity for the whole batch atomically before writing
  const countRes = await tx.query<{ total: string }>(
    'SELECT COALESCE(SUM(quantity), 0) AS total FROM farm_warehouse_items WHERE farm_id = $1',
    [farm.id],
  );
  const currentTotal = Number(countRes.rows[0]?.total ?? 0);
  if (currentTotal + totalYieldToStore > farm.warehouse_capacity) {
    throw badRequest('warehouse_full', 'Kho nông trại đã đầy sức chứa. Hãy nâng cấp kho.');
  }

  let totalXp = 0;
  for (const item of readyItems) {
    await putFarmItem(tx, farm.id, item.harvestedItem, item.quantity, 'crop', item.quality);
    await recordDiscoveredItem(tx, farm.id, item.harvestedItem);
    await tx.query(
      `UPDATE farm_plots
          SET crop_id = NULL,
              planted_at = NULL,
              watered_at = NULL,
              is_fertilized = false,
              fertilizer_type = NULL,
              growth_stage = 'empty',
              crop_quality = NULL,
              updated_at = now()
        WHERE farm_id = $1 AND plot_index = $2`,
      [farm.id, item.plotIndex],
    );
    totalXp += item.xpEarned;
  }

  const xp = await grantFarmXp(tx, farm.id, totalXp);
  const first = readyItems[0]!;

  return {
    ok: true,
    harvestedItem: first.harvestedItem,
    quantity: first.quantity,
    quality: first.quality,
    totalQuantity: totalYieldToStore,
    results: readyItems,
    xpEarned: totalXp,
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

async function buyShopItemLocked(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  itemId: string,
  quantity: number,
  idempotencyKey?: string,
) {
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_FARM_SHOP_QUANTITY) {
    throw badRequest(
      'invalid_quantity',
      `Quantity must be an integer between 1 and ${MAX_FARM_SHOP_QUANTITY}.`,
    );
  }

  // Strict allowlist: ban buying raw crops, livestock yields, pond harvests, orchard fruits, or artisan goods!
  if (!isFarmShopBuyableItem(itemId)) {
    throw badRequest('item_not_for_sale', 'Mặt hàng này không bán tại Tiệm Bác Sáu.');
  }

  const ledgerKey = idempotencyKey ? `farm:shop:buy:${userId}:${idempotencyKey}` : undefined;
  if (ledgerKey) {
    const existing = await tx.query<{ balance_after: number; metadata: Record<string, unknown> | null }>(
      'SELECT balance_after, metadata FROM ledger_entries WHERE idempotency_key = $1 AND user_id = $2',
      [ledgerKey, userId],
    );
    if (existing.rows[0]) {
      const meta = existing.rows[0].metadata;
      if (meta && (meta.itemId !== itemId || meta.quantity !== quantity)) {
        throw conflict('idempotency_conflict', 'Idempotency key reused with different parameters.');
      }
      return {
        ok: true,
        coinBalance: existing.rows[0].balance_after,
        purchased: { itemId, quantity },
      };
    }
  }

  const shopItem = BAC_SAU_SHOP_ITEMS.find((i) => i.id === itemId);
  if (!shopItem) throw badRequest('unknown_item', 'Mặt hàng không tồn tại.');

  const farm = await getOrCreateFarm(tx, userId);
  if (shopItem.unlockLevel && farm.farm_level < shopItem.unlockLevel) {
    throw badRequest(
      'farm_level_required',
      `Cần Nông Trại cấp ${shopItem.unlockLevel} để mua ${shopItem.name}.`,
    );
  }

  const unitPrice = shopItem.coinPrice;
  const totalPrice = unitPrice * quantity;
  if (!Number.isSafeInteger(totalPrice) || totalPrice <= 0) {
    throw badRequest('invalid_quantity', 'Tổng tiền không hợp lệ.');
  }

  const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
  const currentCoin = Number(balRes.rows[0]?.coin ?? 0);
  if (currentCoin < totalPrice) {
    throw badRequest('insufficient_funds', 'Không đủ Xu để mua mặt hàng này.');
  }

  // Zero-Dead-Ends: buying waterwheel_aerator immediately installs Aerator Lv1 on the Lotus Pond!
  if (itemId === 'waterwheel_aerator') {
    if (quantity !== 1) {
      throw badRequest('invalid_quantity', 'Chỉ có thể mua 1 Guồng Nước Sục Khí Oxy.');
    }
    const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
    if (facilities.aerator >= 1) {
      throw badRequest(
        'already_owned',
        'Ao Sen đã lắp Guồng Nước Sục Khí Oxy rồi. Hãy nâng cấp tại Nhà Chính!',
      );
    }
    const ledger = await postLedger(tx, {
      userId,
      currency: 'coin',
      amount: -totalPrice,
      reason: 'farm_shop_buy',
      referenceId: itemId,
      idempotencyKey: ledgerKey,
      metadata: { itemId, quantity, unitPrice },
    });
    facilities.aerator = 1;
    await tx.query('UPDATE farms SET facilities = $2::jsonb, updated_at = now() WHERE id = $1', [
      farm.id,
      JSON.stringify(facilities),
    ]);
    return {
      ok: true,
      coinBalance: ledger.balanceAfter,
      purchased: { itemId, quantity },
      aeratorLevel: 1,
    };
  }

  const countRes = await tx.query<{ total: string }>(
    'SELECT COALESCE(SUM(quantity), 0) AS total FROM farm_warehouse_items WHERE farm_id = $1',
    [farm.id],
  );
  const currentTotal = Number(countRes.rows[0]?.total ?? 0);
  if (currentTotal + quantity > farm.warehouse_capacity) {
    throw badRequest('warehouse_full', 'Không đủ chỗ chứa trong nhà kho Silo.');
  }

  const ledger = await postLedger(tx, {
    userId,
    currency: 'coin',
    amount: -totalPrice,
    reason: 'farm_shop_buy',
    referenceId: itemId,
    idempotencyKey: ledgerKey,
    metadata: { itemId, quantity, unitPrice },
  });

  const dbCategory = getFarmItemMeta(itemId)?.dbCategory ?? 'supply';
  await putFarmItem(tx, farm.id, itemId, quantity, dbCategory, 'normal');

  return {
    ok: true,
    coinBalance: ledger.balanceAfter,
    purchased: { itemId, quantity },
  };
}

async function sellShopProduceLocked(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  itemId: string,
  quantity: number,
  contractId?: string,
  idempotencyKey?: string,
  quality?: CropQuality,
) {
  itemId = normalizeProduceItemId(itemId);
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_FARM_SHOP_QUANTITY) {
    throw badRequest(
      'invalid_quantity',
      `Quantity must be an integer between 1 and ${MAX_FARM_SHOP_QUANTITY}.`,
    );
  }

  const farm = await getOrCreateFarm(tx, userId);
  const { dayKey } = vietnamDayString(ctx.now());

  const actionKey = idempotencyKey ? `farm:sell:${idempotencyKey}` : null;
  const fingerprint = JSON.stringify({ itemId, quantity, contractId, quality: quality ?? null });
  if (actionKey) {
    const prior = await tx.query<{
      fingerprint: string;
      result: {
        ok: boolean;
        coinEarned: number;
        bonusPercent: number;
        fameEarned: number;
        coinBalance: number;
      };
    }>('SELECT fingerprint, result FROM gameplay_actions WHERE user_id = $1 AND action_key = $2', [
      userId,
      actionKey,
    ]);
    if (prior.rows[0]) {
      if (prior.rows[0].fingerprint !== fingerprint) {
        throw conflict('idempotency_conflict', 'Mã thao tác đã được sử dụng.');
      }
      return prior.rows[0].result;
    }
  }

  if (!isSellableProduce(itemId)) {
    throw badRequest('not_produce', 'Chỉ thu mua nông sản.');
  }

  // Locate matching inventory row (accepting legacy short crop id if present in warehouse)
  const inv = await tx.query<FarmWarehouseItemRow>(
    'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND (item_id = $2 OR item_id = $3)',
    [farm.id, itemId, itemId.replace('_harvest', '')],
  );
  const itemRow = inv.rows[0];
  if (!itemRow || itemRow.quantity < quantity) {
    throw badRequest('insufficient_inventory', 'Không đủ nông sản trong kho Silo để bán.');
  }

  const meta = getFarmItemMeta(itemId);
  let unitPrice = meta?.sellPrice ?? 20;
  const crop = Object.values(CROPS).find((c) => c.harvestItemId === itemId || c.id === itemId);
  if (crop) unitPrice = crop.sellPrice;
  const animal = Object.values(ANIMALS).find((a) => a.yieldItemId === itemId || a.yieldItem === itemId);
  if (animal) unitPrice = animal.yieldPrice;
  const pondFish = Object.values(POND_FISHES).find((p) => p.harvestItemId === itemId);
  if (pondFish) unitPrice = Math.floor(pondFish.pricePerKg * pondFish.marketWeightMinKg);
  const orchard = Object.values(ORCHARD_TREES).find((t) => t.harvestItemId === itemId);
  if (orchard) unitPrice = orchard.sellPrice;
  const artisan = Object.values(ARTISAN_RECIPES).find((r) => r.outputItemId === itemId);
  if (artisan) unitPrice = artisan.sellPrice;

  let bonusPercent = 0;
  let fameEarned = 0;
  let totalCoin = calculateFarmSellPrice(unitPrice, quantity, quality ?? 'normal', farm.farm_level);
  let xpEarned = 0;

  if (contractId) {
    const contract = DAILY_MARKET_CONTRACTS.find((c) => c.id === contractId);
    if (
      !contract ||
      contract.requiredItemId !== (crop?.harvestItemId ?? itemId) ||
      quantity !== contract.requiredQuantity
    ) {
      throw badRequest('invalid_contract', 'Sai mặt hàng hoặc số lượng của hợp đồng.');
    }
    const done = await tx.query(
      'INSERT INTO farm_contract_completions(farm_id, contract_id, day) VALUES($1, $2, $3::date) ON CONFLICT DO NOTHING RETURNING contract_id',
      [farm.id, contractId, dayKey],
    );
    if (!done.rowCount) throw conflict('contract_completed', 'Hợp đồng hôm nay đã hoàn thành.');
    bonusPercent = contract.bonusPercent;
    fameEarned = contract.rewardFame;
    totalCoin = contract.rewardCoin;
    xpEarned = FARM_XP_REWARDS.orderFulfillBase;
    await postLedger(tx, {
      userId,
      currency: 'fame',
      amount: fameEarned,
      reason: 'farm_contract',
      idempotencyKey: `farm:contract:${farm.id}:${contractId}:${dayKey}`,
    });
  }

  await takeFarmItem(tx, farm.id, itemRow.item_id, quantity, quality);

  const ledger = await postLedger(tx, {
    userId,
    currency: 'coin',
    amount: totalCoin,
    reason: 'farm_produce_sell',
    referenceId: itemId,
    idempotencyKey: actionKey ? `farm:sell:ledger:${userId}:${idempotencyKey}` : undefined,
    metadata: { itemId, quantity, quality: quality ?? 'normal', contractId, bonusPercent, fameEarned },
  });

  if (xpEarned > 0) {
    await grantFarmXp(tx, farm.id, xpEarned, 25);
  }

  const result = {
    ok: true,
    coinEarned: totalCoin,
    bonusPercent,
    fameEarned,
    coinBalance: ledger.balanceAfter,
  };
  if (actionKey) {
    await tx.query(
      'INSERT INTO gameplay_actions(user_id, action_key, fingerprint, result) VALUES($1, $2, $3, $4)',
      [userId, actionKey, fingerprint, JSON.stringify(result)],
    );
  }
  return result;
}

async function feedAnimalLocked(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  animalId: string,
  feedItemId: string,
) {
  const farm = await getOrCreateFarm(tx, userId);
  const animalRes = await tx.query<FarmAnimalRow>(
    'SELECT * FROM farm_animals WHERE id = $1 AND farm_id = $2 FOR UPDATE',
    [animalId, farm.id],
  );
  const animal = animalRes.rows[0];
  if (!animal) throw notFound('Animal not found on your farm.');
  const definition = Object.values(ANIMALS).find((a) => a.type === animal.animal_type);
  if (!definition || definition.feedItemId !== feedItemId) {
    throw badRequest('invalid_feed', 'Thức ăn không phù hợp.');
  }
  if (animal.fed_at && (!animal.last_yield_at || animal.last_yield_at < animal.fed_at)) {
    throw badRequest('already_fed', 'Hãy thu sản phẩm trước khi cho ăn tiếp.');
  }

  const feedRes = await tx.query<FarmWarehouseItemRow>(
    'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
    [farm.id, feedItemId],
  );
  if (!feedRes.rows[0] || feedRes.rows[0].quantity < 1) {
    throw badRequest('no_feed', 'You do not have this feed in your farm warehouse.');
  }
  await takeFarmItem(tx, farm.id, feedItemId, 1);

  const newHappiness = Math.min(100, animal.happiness + definition.happinessBoost);
  const now = ctx.now();
  await tx.query('UPDATE farm_animals SET happiness = $1, fed_at = $2, updated_at = $2 WHERE id = $3', [
    newHappiness,
    now,
    animalId,
  ]);
  const xp = await grantFarmXp(tx, farm.id, FARM_XP_REWARDS.feedAnimal);

  return {
    ok: true,
    happiness: newHappiness,
    fedAt: now.toISOString(),
    xpEarned: FARM_XP_REWARDS.feedAnimal,
    level: xp.level,
    leveledUp: xp.leveledUp,
  };
}

async function stockPondFishLocked(ctx: AppContext, tx: Tx, userId: string, fishSpecies: string) {
  const definition = POND_FISHES[fishSpecies as PondFishSpecies];
  if (!definition) {
    throw badRequest('invalid_species', 'Invalid fish species.');
  }

  const farm = await getOrCreateFarm(tx, userId);
  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const maxPondCap = facilities.aerator >= 2 ? 20 : facilities.aerator >= 1 ? 16 : 12;
  const count = await tx.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM farm_pond_fishes WHERE farm_id = $1',
    [farm.id],
  );
  if (count.rows[0]!.n >= maxPondCap) {
    throw badRequest('pond_full', `Ao chứa tối đa ${maxPondCap} con.`);
  }
  await takeFarmItem(tx, farm.id, definition.fingerlingItemId, 1);
  const now = ctx.now();
  const inserted = await tx.query<FarmPondFishRow>(
    `INSERT INTO farm_pond_fishes (farm_id, fish_species, current_weight_kg, stocked_at, growth_stage)
     VALUES ($1, $2, 0.10, $3, 'fingerling')
     RETURNING *`,
    [farm.id, fishSpecies, now],
  );
  const f = inserted.rows[0]!;

  return {
    ok: true,
    fish: {
      id: f.id,
      species: f.fish_species,
      weightKg: Number(f.current_weight_kg),
      currentWeightKg: Number(f.current_weight_kg),
      stage: f.growth_stage,
      growthStage: f.growth_stage,
    },
  };
}

async function upgradeWarehouseLocked(ctx: AppContext, tx: Tx, userId: string, idempotencyKey?: string) {
  const farm = await getOrCreateFarm(tx, userId);
  const currentCapacity = farm.warehouse_capacity;
  const ledgerKey = idempotencyKey ? `farm:warehouse:upgrade:${userId}:${idempotencyKey}` : undefined;

  const replay = async () => {
    if (!ledgerKey) return null;
    const existing = await tx.query<{ balance_after: number; metadata: Record<string, unknown> | null }>(
      'SELECT balance_after, metadata FROM ledger_entries WHERE idempotency_key = $1 AND user_id = $2',
      [ledgerKey, userId],
    );
    if (existing.rows[0]) {
      const recordedCapacity = (existing.rows[0].metadata?.newCapacity as number) ?? farm.warehouse_capacity;
      return {
        ok: true,
        newCapacity: recordedCapacity,
        siloLevel: siloLevelForCapacity(recordedCapacity),
        coinBalance: existing.rows[0].balance_after,
      };
    }
    return null;
  };

  const prior = await replay();
  if (prior) return prior;

  if (currentCapacity >= MAX_WAREHOUSE_CAPACITY) {
    throw badRequest('warehouse_max', 'Kho đã đạt cấp tối đa.');
  }

  const nextTier = WAREHOUSE_UPGRADE_TIERS.find((t) => t.capacity > currentCapacity);
  if (!nextTier) {
    throw badRequest('warehouse_max', 'Kho đã đạt cấp tối đa.');
  }
  const upgradeCost = nextTier.upgradeCostCoin;
  const newCapacity = nextTier.capacity;

  const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [userId]);
  if (Number(balRes.rows[0]?.coin ?? 0) < upgradeCost) {
    throw badRequest('insufficient_funds', 'Không đủ Xu để nâng cấp kho Silo.');
  }

  try {
    const ledger = await postLedger(tx, {
      userId,
      currency: 'coin',
      amount: -upgradeCost,
      reason: 'farm_warehouse_upgrade',
      referenceId: String(newCapacity),
      idempotencyKey: ledgerKey,
      metadata: { newCapacity, upgradeCost, tier: nextTier.tier },
    });

    const facilities = parseFacilities(farm.facilities, newCapacity);
    facilities.silo = siloLevelForCapacity(newCapacity);

    await tx.query(
      'UPDATE farms SET warehouse_capacity = $1, facilities = $2::jsonb, updated_at = now() WHERE id = $3',
      [newCapacity, JSON.stringify(facilities), farm.id],
    );

    return {
      ok: true,
      newCapacity,
      siloLevel: facilities.silo,
      coinBalance: ledger.balanceAfter,
    };
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      const again = await replay();
      if (again) return again;
    }
    throw err;
  }
}

export async function updateFarmSettings(
  ctx: AppContext,
  userId: string,
  isPublic?: boolean,
  password?: string | null,
) {
  let newHashPrecomputed: string | null | undefined;
  if (password === null || password === '') {
    newHashPrecomputed = null;
  } else if (typeof password === 'string') {
    // Compute Argon2id outside the DB advisory lock so transactions remain short.
    newHashPrecomputed = await hashPassword(password);
  }

  const res = await farmMutation(ctx, userId, async (tx) => {
    const farm = await getOrCreateFarm(tx, userId);
    const newHash = newHashPrecomputed !== undefined ? newHashPrecomputed : farm.password_hash;
    const newPublic = isPublic !== undefined ? isPublic : farm.is_public;

    await tx.query(
      'UPDATE farms SET is_public = $1, password_hash = $2, access_version = gen_random_uuid(), updated_at = now() WHERE id = $3',
      [newPublic, newHash, farm.id],
    );

    return {
      ok: true,
      isPublic: newPublic,
      hasPassword: Boolean(newHash),
    };
  });

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'settings',
    updatedAt: ctx.now().getTime(),
  });

  return res;
}

export async function authenticateFarmVisitor(
  ctx: AppContext,
  visitorId: string,
  farmOwnerId: string,
  password?: string,
) {
  const farmRes = await ctx.db.query<FarmRecord>('SELECT * FROM farms WHERE user_id = $1', [farmOwnerId]);
  const farm = farmRes.rows[0];
  if (!farm) throw notFound('Farm not found.');
  if (visitorId !== farmOwnerId && !farm.is_public && !farm.password_hash) {
    throw forbidden('Trang trại này đang đóng cửa.');
  }

  if (visitorId !== farmOwnerId && !farm.is_public && farm.password_hash) {
    if (!password) throw unauthorized('Password required.');
    const valid = await verifyPassword(farm.password_hash, password);
    if (!valid) throw unauthorized('Mật khẩu trang trại không chính xác.');
  }

  // Rotate & delete any prior fauth token for this visitor-owner pair so Redis keys stay bounded.
  const pairKey = `fauth:pair:${farmOwnerId}:${visitorId}`;
  const prevToken = await ctx.redis.get(pairKey).catch(() => null);
  const token = `fauth_${randomBytes(24).toString('base64url')}`;
  const pipe = ctx.redis.pipeline();
  if (prevToken) pipe.del(`fauth:${prevToken}`);
  pipe.set(
    `fauth:${token}`,
    JSON.stringify({ ownerId: farmOwnerId, visitorId, farmVersion: farm.access_version }),
    'EX',
    86400,
  );
  pipe.set(pairKey, token, 'EX', 86400);
  pipe.set(`farm:grant:${farmOwnerId}:${visitorId}`, farm.access_version, 'EX', 86400);
  await pipe.exec();
  return {
    ok: true,
    farmAuthToken: token,
  };
}

export async function unlockPlot(
  ctx: AppContext,
  userId: string,
  plotIndex: number,
  idempotencyKey?: string,
) {
  const res = await farmMutation(ctx, userId, (tx) =>
    unlockPlotLocked(ctx, tx, userId, plotIndex, idempotencyKey),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'plot',
    plotIndices: [plotIndex],
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function plantSeed(
  ctx: AppContext,
  userId: string,
  plotIndex: number | undefined,
  seedItemId: string,
  useFertilizer?: boolean,
  targetFarmOwnerId?: string,
  extra?: { plotIndices?: number[]; fertilizerType?: FertilizerType; idempotencyKey?: string },
) {
  const res = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    extra?.idempotencyKey,
    'farm:plots:plant',
    {
      plotIndex,
      plotIndices: extra?.plotIndices,
      seedItemId,
      useFertilizer,
      fertilizerType: extra?.fertilizerType,
      targetFarmOwnerId,
    },
    (tx) =>
      plantSeedLocked(ctx, tx, userId, {
        plotIndex,
        plotIndices: extra?.plotIndices,
        seedItemId,
        useFertilizer,
        fertilizerType: extra?.fertilizerType,
        targetFarmOwnerId,
      }),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'plot',
    plotIndices: res.plots.map((p) => p.plotIndex),
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function waterPlot(
  ctx: AppContext,
  userId: string,
  plotIndex: number | undefined,
  ownerId?: string,
  extra?: { plotIndices?: number[]; idempotencyKey?: string },
) {
  const targetOwner = ownerId ?? userId;
  const res = await farmIdempotentMutation(
    ctx,
    userId,
    targetOwner,
    extra?.idempotencyKey,
    'farm:plots:water',
    { plotIndex, plotIndices: extra?.plotIndices, targetOwner },
    (tx) =>
      waterPlotLocked(ctx, tx, userId, {
        plotIndex,
        plotIndices: extra?.plotIndices,
        farmOwnerId: ownerId,
      }),
  );
  await publishFarmDelta(ctx, {
    ownerId: targetOwner,
    actorId: userId,
    kind: 'plot',
    plotIndices: res.plotIndices,
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function harvestPlot(
  ctx: AppContext,
  userId: string,
  plotIndex: number | undefined,
  ownerId?: string,
  extra?: { plotIndices?: number[]; idempotencyKey?: string },
) {
  const res = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    extra?.idempotencyKey,
    'farm:plots:harvest',
    { plotIndex, plotIndices: extra?.plotIndices, ownerId },
    (tx) =>
      harvestPlotLocked(ctx, tx, userId, {
        plotIndex,
        plotIndices: extra?.plotIndices,
        farmOwnerId: ownerId,
      }),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'plot',
    plotIndices: res.results.map((r) => r.plotIndex),
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function buyShopItem(
  ctx: AppContext,
  userId: string,
  itemId: string,
  quantity: number,
  idempotencyKey?: string,
) {
  const res = await farmMutation(ctx, userId, (tx) =>
    buyShopItemLocked(ctx, tx, userId, itemId, quantity, idempotencyKey),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: itemId === 'waterwheel_aerator' ? 'upgrade' : 'plot',
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function sellShopProduce(
  ctx: AppContext,
  userId: string,
  itemId: string,
  quantity: number,
  contractId?: string,
  idempotencyKey?: string,
  quality?: CropQuality,
) {
  const res = await farmMutation(ctx, userId, (tx) =>
    sellShopProduceLocked(ctx, tx, userId, itemId, quantity, contractId, idempotencyKey, quality),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: contractId ? 'order' : 'shipping',
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function feedAnimal(
  ctx: AppContext,
  userId: string,
  animalId: string,
  feedItemId: string,
  idempotencyKey?: string,
) {
  const res = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:animal:feed',
    { animalId, feedItemId },
    (tx) => feedAnimalLocked(ctx, tx, userId, animalId, feedItemId),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'animal',
    animalId,
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function stockPondFish(
  ctx: AppContext,
  userId: string,
  species: string,
  idempotencyKey?: string,
) {
  const res = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:pond:stock',
    { species },
    (tx) => stockPondFishLocked(ctx, tx, userId, species),
  );
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'pond',
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function upgradeWarehouse(ctx: AppContext, userId: string, key?: string) {
  const res = await farmMutation(ctx, userId, (tx) => upgradeWarehouseLocked(ctx, tx, userId, key));
  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'upgrade',
    updatedAt: ctx.now().getTime(),
  });
  return res;
}

export async function careFarm(
  ctx: AppContext,
  userId: string,
  key: string,
  kind: 'raise' | 'collect' | 'pond-feed' | 'pond-harvest',
  id: string,
) {
  const res = await gameplayAction(ctx, userId, key, JSON.stringify({ kind, id }), async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['farm:' + userId]);
    const farm = await getOrCreateFarm(tx, userId);
    if (kind === 'raise') {
      const def = Object.values(ANIMALS).find((a) => a.stockItemId === id);
      if (!def) throw badRequest('invalid_animal', 'Giống vật nuôi không tồn tại.');
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      await assertHousingCapacityTx(tx, farm.id, def.type, facilities);
      await takeFarmItem(tx, farm.id, id, 1);
      await tx.query('INSERT INTO farm_animals(farm_id, animal_type, name, zone_id) VALUES($1, $2, $3, $4)', [
        farm.id,
        def.type,
        def.name,
        zoneForAnimalType(def.type),
      ]);
    } else if (kind === 'collect') {
      await collectAnimalProduceTx(ctx, tx, userId, id);
    } else if (kind === 'pond-feed') {
      await feedPondFishTx(ctx, tx, userId, id);
    } else {
      await harvestPondFishTx(ctx, tx, userId, id);
    }
    return { ok: true };
  });

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: kind === 'pond-feed' || kind === 'pond-harvest' ? 'pond' : 'animal',
    animalId: kind === 'collect' ? id : undefined,
    updatedAt: ctx.now().getTime(),
  });
  return res;
}
