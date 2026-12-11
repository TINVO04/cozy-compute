import {
  CROPS,
  CROP_QUALITIES,
  FARM_TOOL_TIERS,
  FARM_XP_REWARDS,
  FARM_ZONE_UNLOCKS,
  FERTILIZER_DEFS,
  TRACTOR_FUEL_CONFIG,
  TRACTOR_TIERS,
  getAnyFarmPlotRect,
  getPlotZoneId,
  isPlotMoist,
  isValleySubZone,
  rollCropQuality,
  validateTractorSweepPlots,
  type ActiveTractorTier,
  type CropId,
  type CropQuality,
  type FarmTractorSweepResult,
  type FertilizerType,
  type TractorSweepMode,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { badRequest, notFound, rateLimited } from '../errors.js';
import { postLedger } from '../ledger.js';
import {
  computeEffectiveSprinklerMap,
  computePlotView,
  ensureFarmTractor,
  farmIdempotentMutation,
  formatTractorState,
  getFarmScarecrowQualityBonusPct,
  getOrCreateFarm,
  getWateringCanMoistureSec,
  grantFarmXp,
  parseFacilities,
  parseTools,
  parseUnlockedZones,
  publishFarmDelta,
  putFarmItem,
  recordDiscoveredItem,
  resolveFarmWeatherBuff,
  takeFarmItem,
  verifyFarmProximity,
  type FarmPlotRow,
  type FarmTractorRow,
  type FarmWarehouseItemRow,
} from './farm-core.js';

export async function unlockTractor(ctx: AppContext, userId: string, idempotencyKey: string) {
  const tierDef = TRACTOR_TIERS[1];
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:tractor:unlock',
    { tier: 1 },
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      await ensureFarmTractor(tx, farm.id);
      const locked = await tx.query<FarmTractorRow>(
        'SELECT * FROM farm_tractor WHERE farm_id = $1 FOR UPDATE',
        [farm.id],
      );
      const tractor = locked.rows[0]!;
      if (tractor.tier >= 1) {
        throw badRequest('already_unlocked', 'Bạn đã mở khóa Máy Cày Nông Trại rồi.');
      }
      if (farm.farm_level < tierDef.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${tierDef.requiredFarmLevel} để mở khóa ${tierDef.name}.`,
        );
      }

      if (tierDef.requiredParts > 0) {
        await takeFarmItem(tx, farm.id, TRACTOR_FUEL_CONFIG.partItemId, tierDef.requiredParts);
      }

      const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
        userId,
      ]);
      if (Number(balRes.rows[0]?.coin ?? 0) < tierDef.upgradeCostCoin) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để mở khóa Máy Cày.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -tierDef.upgradeCostCoin,
        reason: 'farm_tractor_unlock',
        referenceId: 'tractor:lv1',
        idempotencyKey: `farm:tractor:unlock:${userId}:${idempotencyKey}`,
        metadata: { tier: 1, cost: tierDef.upgradeCostCoin },
      });

      const updated = await tx.query<FarmTractorRow>(
        `UPDATE farm_tractor
            SET tier = 1,
                fuel = $2,
                max_fuel = $2,
                updated_at = now()
          WHERE farm_id = $1
          RETURNING *`,
        [farm.id, tierDef.maxFuel],
      );

      const xpEarned = 35;
      const xp = await grantFarmXp(tx, farm.id, xpEarned, 20);
      return {
        ok: true,
        tractor: formatTractorState(updated.rows[0]!),
        coinBalance: ledger.balanceAfter,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'tractor',
    tractorTier: result.tractor.tier,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function upgradeTractor(ctx: AppContext, userId: string, idempotencyKey: string) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:tractor:upgrade',
    {},
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      await ensureFarmTractor(tx, farm.id);
      const locked = await tx.query<FarmTractorRow>(
        'SELECT * FROM farm_tractor WHERE farm_id = $1 FOR UPDATE',
        [farm.id],
      );
      const tractor = locked.rows[0]!;
      if (tractor.tier < 1) {
        throw badRequest('tractor_locked', 'Hãy mở khóa Máy Cày Lv.1 trước khi nâng cấp.');
      }
      if (tractor.tier >= 3) {
        throw badRequest('tractor_max_tier', 'Máy Cày đã đạt cấp tối đa (Lv.3).');
      }

      const nextTier = (tractor.tier + 1) as ActiveTractorTier;
      const nextDef = TRACTOR_TIERS[nextTier];
      if (farm.farm_level < nextDef.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${nextDef.requiredFarmLevel} để nâng cấp lên ${nextDef.name}.`,
        );
      }

      if (nextDef.requiredParts > 0) {
        const partRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, TRACTOR_FUEL_CONFIG.partItemId],
        );
        if (!partRes.rows[0] || partRes.rows[0].quantity < nextDef.requiredParts) {
          throw badRequest(
            'insufficient_parts',
            `Cần ${nextDef.requiredParts} Linh Kiện Máy Cày trong Kho Silo để nâng cấp.`,
          );
        }
        await takeFarmItem(tx, farm.id, TRACTOR_FUEL_CONFIG.partItemId, nextDef.requiredParts);
      }

      const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
        userId,
      ]);
      if (Number(balRes.rows[0]?.coin ?? 0) < nextDef.upgradeCostCoin) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để nâng cấp Máy Cày.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -nextDef.upgradeCostCoin,
        reason: 'farm_tractor_upgrade',
        referenceId: `tractor:lv${nextTier}`,
        idempotencyKey: `farm:tractor:upgrade:${userId}:${idempotencyKey}`,
        metadata: { nextTier, cost: nextDef.upgradeCostCoin, partsUsed: nextDef.requiredParts },
      });

      const updated = await tx.query<FarmTractorRow>(
        `UPDATE farm_tractor
            SET tier = $2,
                max_fuel = $3,
                fuel = $3,
                updated_at = now()
          WHERE farm_id = $1
          RETURNING *`,
        [farm.id, nextTier, nextDef.maxFuel],
      );

      const xpEarned = 50;
      const xp = await grantFarmXp(tx, farm.id, xpEarned, 30);
      return {
        ok: true,
        tractor: formatTractorState(updated.rows[0]!),
        coinBalance: ledger.balanceAfter,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'tractor',
    tractorTier: result.tractor.tier,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function refuelTractor(
  ctx: AppContext,
  userId: string,
  params: { source: 'fuel_item' | 'coin'; quantity?: number },
  idempotencyKey: string,
) {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:tractor:refuel',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      await ensureFarmTractor(tx, farm.id);
      const locked = await tx.query<FarmTractorRow>(
        'SELECT * FROM farm_tractor WHERE farm_id = $1 FOR UPDATE',
        [farm.id],
      );
      const tractor = locked.rows[0]!;
      if (tractor.tier < 1) {
        throw badRequest('tractor_locked', 'Hãy mở khóa Máy Cày trước khi nạp nhiên liệu.');
      }

      const missingFuel = Math.max(0, tractor.max_fuel - tractor.fuel);
      if (missingFuel <= 0) {
        throw badRequest('fuel_full', 'Bình nhiên liệu Máy Cày đã đầy.');
      }

      let fuelAdded = 0;
      let coinSpent = 0;
      let coinBalance = 0;

      if (params.source === 'fuel_item') {
        const requestedCanisters = params.quantity ?? 1;
        if (!Number.isInteger(requestedCanisters) || requestedCanisters < 1 || requestedCanisters > 20) {
          throw badRequest('invalid_quantity', 'Số bình nhiên liệu phải từ 1 đến 20.');
        }
        if (missingFuel < 5) {
          throw badRequest(
            'nearly_full',
            `Bình máy cày gần đầy (chỉ thiếu ${missingFuel}L). Hãy dùng thêm hoặc nạp khẩn cấp bằng Xu để tránh lãng phí bình 30L!`,
          );
        }
        const maxNeededCanisters = Math.max(1, Math.ceil(missingFuel / TRACTOR_FUEL_CONFIG.fuelPerCanister));
        const canistersUsed = Math.min(requestedCanisters, maxNeededCanisters);
        await takeFarmItem(tx, farm.id, TRACTOR_FUEL_CONFIG.fuelItemId, canistersUsed);
        fuelAdded = Math.min(missingFuel, canistersUsed * TRACTOR_FUEL_CONFIG.fuelPerCanister);
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        coinBalance = Number(balRes.rows[0]?.coin ?? 0);
      } else {
        const desiredFuel =
          params.quantity !== undefined ? Math.min(missingFuel, params.quantity) : missingFuel;
        if (!Number.isInteger(desiredFuel) || desiredFuel < 1 || desiredFuel > 500) {
          throw badRequest('invalid_quantity', 'Lượng nhiên liệu nạp phải từ 1 đến 500.');
        }
        coinSpent = desiredFuel * TRACTOR_FUEL_CONFIG.emergencyCoinPerFuel;
        if (!Number.isSafeInteger(coinSpent) || coinSpent <= 0) {
          throw badRequest('invalid_quantity', 'Chi phí nhiên liệu không hợp lệ.');
        }
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        if (Number(balRes.rows[0]?.coin ?? 0) < coinSpent) {
          throw badRequest('insufficient_funds', 'Không đủ Xu để nạp nhiên liệu khẩn cấp.');
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -coinSpent,
          reason: 'farm_tractor_refuel',
          referenceId: 'tractor:fuel',
          idempotencyKey: `farm:tractor:refuel:${userId}:${idempotencyKey}`,
          metadata: { fuelAdded: desiredFuel, coinSpent },
        });
        coinBalance = ledger.balanceAfter;
        fuelAdded = desiredFuel;
      }

      const nextFuel = Math.min(tractor.max_fuel, tractor.fuel + fuelAdded);
      const updated = await tx.query<FarmTractorRow>(
        'UPDATE farm_tractor SET fuel = $2, updated_at = now() WHERE farm_id = $1 RETURNING *',
        [farm.id, nextFuel],
      );

      return {
        ok: true,
        source: params.source,
        fuelAdded,
        fuelRemaining: nextFuel,
        coinSpent,
        coinBalance,
        tractor: formatTractorState(updated.rows[0]!),
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'tractor',
    tractorTier: result.tractor.tier,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

function sweepErrorMessage(reason: string): string {
  switch (reason) {
    case 'invalid_tier':
      return 'Bạn chưa mở khóa Máy Cày Nông Trại.';
    case 'empty_plots':
      return 'Thiếu danh sách ô đất cần quét.';
    case 'too_many_plots':
      return 'Số ô đất vượt quá tầm quét của cấp Máy Cày hiện tại.';
    case 'cross_bed':
      return 'Máy cày chỉ có thể quét các ô đất trong cùng một luống.';
    case 'cross_row_lv1':
      return 'Máy Cày Lv.1 chỉ quét tối đa 4 ô trên cùng một hàng.';
    default:
      return 'Danh sách ô đất quét máy cày không hợp lệ.';
  }
}

export async function sweepTractor(
  ctx: AppContext,
  userId: string,
  params: {
    mode: TractorSweepMode;
    plotIndices: number[];
    seedItemId?: string;
    fertilizerType?: FertilizerType;
  },
  idempotencyKey: string,
): Promise<FarmTractorSweepResult & { ok: true; level: number; leveledUp: boolean }> {
  const weatherBuff = await resolveFarmWeatherBuff(ctx);

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:tractor:sweep',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      await ensureFarmTractor(tx, farm.id);
      const locked = await tx.query<FarmTractorRow>(
        'SELECT * FROM farm_tractor WHERE farm_id = $1 FOR UPDATE',
        [farm.id],
      );
      const tractor = locked.rows[0]!;
      if (tractor.tier !== 1 && tractor.tier !== 2 && tractor.tier !== 3) {
        throw badRequest('tractor_locked', 'Hãy mở khóa Máy Cày Nông Trại trước khi sử dụng.');
      }

      const tier = tractor.tier as ActiveTractorTier;
      const tierDef = TRACTOR_TIERS[tier];
      const now = ctx.now();
      const nowMs = now.getTime();

      // Server-authoritative per-tractor sweep cooldown
      if (tractor.last_sweep_at) {
        const elapsedMs = nowMs - tractor.last_sweep_at.getTime();
        if (elapsedMs >= 0 && elapsedMs < tierDef.sweepCooldownMs) {
          const retryAfterSec = Math.max(1, Math.ceil((tierDef.sweepCooldownMs - elapsedMs) / 1000));
          throw rateLimited(
            retryAfterSec,
            'farm.tractor.sweep',
            'Máy cày đang hồi lượt quét, vui lòng chờ một lát.',
          );
        }
      }

      // Authoritative bed/row geometry validation
      const validation = validateTractorSweepPlots(tier, params.plotIndices);
      if (!validation.ok) {
        throw badRequest(validation.reason, sweepErrorMessage(validation.reason));
      }

      // Server-authoritative spatial proximity + mounted tractor check (using bounding center of sweep plots)
      let cxSum = 0;
      let cySum = 0;
      for (const idx of validation.uniqueIndices) {
        const r = getAnyFarmPlotRect(idx);
        cxSum += r.x + r.w / 2;
        cySum += r.y + r.h / 2;
      }
      await verifyFarmProximity(
        ctx,
        userId,
        userId,
        {
          mapKind: validation.mapKind,
          x: cxSum / validation.uniqueIndices.length,
          y: cySum / validation.uniqueIndices.length,
        },
        { maxDistPx: 360, requireDrivingTractor: true },
      );

      const unlockedZones = parseUnlockedZones(farm.unlocked_zones);
      if (!unlockedZones.includes(validation.bedId)) {
        throw badRequest(
          'zone_locked',
          `Hãy mở khóa khu vực ${FARM_ZONE_UNLOCKS[validation.bedId].label} trước khi đưa máy cày vào.`,
        );
      }

      if (tractor.fuel < tierDef.fuelPerSweep) {
        throw badRequest(
          'insufficient_fuel',
          `Cần tối thiểu ${tierDef.fuelPerSweep} nhiên liệu để quét luống (hiện còn ${tractor.fuel}).`,
        );
      }

      const allPlotsRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC',
        [farm.id],
      );
      const sprinklerMap = computeEffectiveSprinklerMap(allPlotsRes.rows);
      const targetPlotsRes = await tx.query<FarmPlotRow>(
        'SELECT * FROM farm_plots WHERE farm_id = $1 AND plot_index = ANY($2::smallint[]) FOR UPDATE',
        [farm.id, validation.uniqueIndices],
      );
      const byIndex = new Map(targetPlotsRes.rows.map((p) => [p.plot_index, p]));
      for (const idx of validation.uniqueIndices) {
        if (!byIndex.has(idx)) throw notFound('Không tìm thấy ô đất.');
      }

      const tools = parseTools(farm.tools);
      const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
      const moistureSec = getWateringCanMoistureSec(tools);

      const affectedPlots: number[] = [];
      const skippedPlots: number[] = [];
      const harvestedMap = new Map<string, { itemId: string; quality: CropQuality; quantity: number }>();
      let xpEarned = 0;
      let siloFullPaused = false;

      if (params.mode === 'till') {
        for (const idx of validation.uniqueIndices) {
          const plot = byIndex.get(idx)!;
          if (!plot.is_unlocked || plot.crop_id || plot.is_tilled) {
            skippedPlots.push(idx);
          } else {
            affectedPlots.push(idx);
          }
        }
        if (affectedPlots.length === 0) {
          throw badRequest('no_eligible_plots', 'Không có ô đất trống nào cần xới trong tầm quét máy cày.');
        }
        await tx.query(
          'UPDATE farm_plots SET is_tilled = true, updated_at = $3 WHERE farm_id = $1 AND plot_index = ANY($2::smallint[])',
          [farm.id, affectedPlots, now],
        );
        xpEarned = affectedPlots.length * (FARM_XP_REWARDS.till + 1);
      } else if (params.mode === 'water') {
        const snapshots = new Map<number, number>();
        for (const idx of validation.uniqueIndices) {
          const plot = byIndex.get(idx)!;
          if (!plot.is_unlocked || (!plot.is_tilled && !plot.crop_id)) {
            skippedPlots.push(idx);
            continue;
          }
          const view = computePlotView(
            plot,
            sprinklerMap.get(idx) ?? 0,
            tools,
            facilities,
            weatherBuff,
            nowMs,
          );
          if (view.dto.growthStage === 'mature') {
            skippedPlots.push(idx);
            continue;
          }
          const zoneDef = FARM_ZONE_UNLOCKS[getPlotZoneId(idx)];
          const hasAutoWater =
            zoneDef.autoMoisture ||
            (sprinklerMap.get(idx) ?? 0) > 0 ||
            (!zoneDef.weatherProof && weatherBuff.autoWatersOutdoor);
          const alreadyMoist = hasAutoWater || isPlotMoist(plot.watered_at, nowMs, moistureSec);
          if (alreadyMoist) {
            skippedPlots.push(idx);
          } else {
            if (plot.crop_id && plot.planted_at) {
              snapshots.set(idx, view.accumulatedBaseSec);
            }
            affectedPlots.push(idx);
          }
        }
        if (affectedPlots.length === 0) {
          throw badRequest(
            'no_eligible_plots',
            'Không có ô đất đã cuốc/đang lớn nào cần tưới trong tầm quét.',
          );
        }
        for (const idx of affectedPlots) {
          const acc = snapshots.get(idx);
          await tx.query(
            `UPDATE farm_plots
                SET watered_at = $3,
                    last_watered_by = $4,
                    growth_accumulated_sec = COALESCE($5, growth_accumulated_sec),
                    growth_updated_at = CASE WHEN $5 IS NOT NULL THEN $3 ELSE growth_updated_at END,
                    updated_at = $3
              WHERE farm_id = $1 AND plot_index = $2`,
            [farm.id, idx, now, userId, acc ?? null],
          );
        }
        xpEarned = affectedPlots.length * FARM_XP_REWARDS.water;
      } else if (params.mode === 'plant') {
        if (!params.seedItemId) {
          throw badRequest('invalid_seed', 'Hãy chọn hạt giống trước khi gieo bằng máy cày.');
        }
        const cropEntry = Object.values(CROPS).find((c) => c.seedItemId === params.seedItemId);
        if (!cropEntry) throw badRequest('invalid_seed', 'Loại hạt giống không tồn tại.');
        if (farm.farm_level < cropEntry.unlockLevel) {
          throw badRequest(
            'farm_level_required',
            `Cần Nông Trại cấp ${cropEntry.unlockLevel} để trồng ${cropEntry.name}.`,
          );
        }
        if (cropEntry.greenhouseOnly && validation.bedId !== 'greenhouse') {
          throw badRequest('greenhouse_only', `${cropEntry.name} chỉ có thể trồng trong Nhà Kính Bốn Mùa!`);
        }
        if (cropEntry.valleyOnly && !isValleySubZone(validation.bedId)) {
          throw badRequest('valley_only', `${cropEntry.name} chỉ có thể trồng trên Đồi Thung Lũng Hoa!`);
        }

        const candidatePlots: number[] = [];
        let hasUntilledEmpty = false;
        for (const idx of validation.uniqueIndices) {
          const plot = byIndex.get(idx)!;
          if (!plot.is_unlocked || plot.crop_id) {
            skippedPlots.push(idx);
          } else if (!plot.is_tilled) {
            hasUntilledEmpty = true;
            skippedPlots.push(idx);
          } else {
            candidatePlots.push(idx);
          }
        }
        if (candidatePlots.length === 0) {
          if (hasUntilledEmpty) {
            throw badRequest(
              'plot_not_tilled',
              'Ô đất chưa xới! Hãy quét chế độ Xới Đất [1] trước khi Gieo Hạt [3].',
            );
          }
          throw badRequest('no_eligible_plots', 'Không có ô đất trống đã xới nào để gieo hạt.');
        }

        const seedInv = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, params.seedItemId],
        );
        const availableSeeds = seedInv.rows[0]?.quantity ?? 0;
        if (availableSeeds <= 0) {
          throw badRequest('insufficient_seeds', 'Bạn không còn hạt giống này trong Kho Silo.');
        }

        const plantCount = Math.min(candidatePlots.length, availableSeeds);
        const toPlant = candidatePlots.slice(0, plantCount);
        for (const unplanted of candidatePlots.slice(plantCount)) {
          skippedPlots.push(unplanted);
        }

        await takeFarmItem(tx, farm.id, params.seedItemId, toPlant.length);

        let appliedFert: FertilizerType | null = null;
        if (params.fertilizerType) {
          const fertDef = FERTILIZER_DEFS[params.fertilizerType];
          if (!fertDef) throw badRequest('invalid_fertilizer', 'Loại phân bón không hợp lệ.');
          // Only consume fertilizer for plots that don't already have fertilizer applied!
          const needFertCount = toPlant.filter((idx) => {
            const p = byIndex.get(idx)!;
            return !p.fertilizer_type && !p.is_fertilized;
          }).length;
          if (needFertCount > 0) {
            await takeFarmItem(tx, farm.id, fertDef.itemId, needFertCount);
            appliedFert = fertDef.type;
          }
        }

        for (const idx of toPlant) {
          const plot = byIndex.get(idx)!;
          const existingFert: FertilizerType | null =
            plot.fertilizer_type === 'bio' ||
            plot.fertilizer_type === 'worm' ||
            plot.fertilizer_type === 'golden'
              ? plot.fertilizer_type
              : plot.is_fertilized
                ? 'bio'
                : null;
          const effectiveFert: FertilizerType | null = existingFert ?? appliedFert;
          const isFert = effectiveFert !== null;

          await tx.query(
            `UPDATE farm_plots
                SET crop_id = $1,
                    planted_at = $2,
                    watered_at = NULL,
                    growth_accumulated_sec = 0,
                    growth_updated_at = $2,
                    is_fertilized = $3,
                    fertilizer_type = $4,
                    growth_stage = 'seed',
                    is_tilled = true,
                    updated_at = $2
              WHERE farm_id = $5 AND plot_index = $6`,
            [cropEntry.id, now, isFert, effectiveFert, farm.id, idx],
          );
          affectedPlots.push(idx);
        }
        xpEarned = affectedPlots.length * FARM_XP_REWARDS.plant;
      } else {
        // Harvest mode
        const scarecrowQualityBonusPct = await getFarmScarecrowQualityBonusPct(tx, farm.id, nowMs);
        const scytheDef =
          FARM_TOOL_TIERS.scythe.find((t) => t.tier === tools.scythe) ?? FARM_TOOL_TIERS.scythe[0]!;
        const effectiveDoubleChance = Math.max(
          scytheDef.doubleHarvestChance ?? 0,
          tierDef.doubleHarvestChance,
        );
        const countRes = await tx.query<{ total: string }>(
          'SELECT COALESCE(SUM(quantity), 0) AS total FROM farm_warehouse_items WHERE farm_id = $1',
          [farm.id],
        );
        let remainingSilo = Math.max(0, farm.warehouse_capacity - Number(countRes.rows[0]?.total ?? 0));

        for (const idx of validation.uniqueIndices) {
          const plot = byIndex.get(idx)!;
          if (!plot.is_unlocked || !plot.crop_id) {
            skippedPlots.push(idx);
            continue;
          }
          const view = computePlotView(
            plot,
            sprinklerMap.get(idx) ?? 0,
            tools,
            facilities,
            weatherBuff,
            nowMs,
          );
          if (view.dto.growthStage !== 'mature') {
            skippedPlots.push(idx);
            continue;
          }
          const cropDef = CROPS[plot.crop_id as CropId];
          if (!cropDef) {
            skippedPlots.push(idx);
            continue;
          }

          const zoneDef = FARM_ZONE_UNLOCKS[view.dto.zoneId];
          const fertType = view.dto.fertilizerType;
          const wasMoist = view.isMoist || Boolean(plot.watered_at);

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
          if (effectiveDoubleChance > 0 && ctx.rng() < effectiveDoubleChance) {
            yieldQty *= 2;
          }

          if (remainingSilo < yieldQty) {
            siloFullPaused = true;
            skippedPlots.push(idx);
            continue;
          }

          const quality = rollCropQuality(ctx.rng, {
            isMoist: wasMoist,
            fertilizerType: fertType,
            farmLevel: farm.farm_level,
            zoneQualityBonusPct: view.zoneQualityBonusPct,
            sprinklerTier: view.effectiveSprinklerTier,
            scarecrowQualityBonusPct,
            tractorQualityBonusPct: tierDef.harvestQualityBonusPct,
          });

          await putFarmItem(tx, farm.id, cropDef.harvestItemId, yieldQty, 'crop', quality);
          await recordDiscoveredItem(tx, farm.id, cropDef.harvestItemId);
          remainingSilo -= yieldQty;

          await tx.query(
            `UPDATE farm_plots
                SET crop_id = NULL,
                    planted_at = NULL,
                    watered_at = NULL,
                    growth_accumulated_sec = 0,
                    growth_updated_at = NULL,
                    is_fertilized = false,
                    fertilizer_type = NULL,
                    growth_stage = 'empty',
                    crop_quality = NULL,
                    updated_at = $3
              WHERE farm_id = $1 AND plot_index = $2`,
            [farm.id, idx, now],
          );

          affectedPlots.push(idx);
          xpEarned += cropDef.harvestXp + CROP_QUALITIES[quality].xpBonus;
          const aggKey = `${cropDef.harvestItemId}:${quality}`;
          const prev = harvestedMap.get(aggKey);
          if (prev) prev.quantity += yieldQty;
          else harvestedMap.set(aggKey, { itemId: cropDef.harvestItemId, quality, quantity: yieldQty });
        }

        if (affectedPlots.length === 0) {
          if (siloFullPaused) {
            throw badRequest('warehouse_full', 'Kho Silo đã đầy, không đủ chỗ để máy cày thu hoạch.');
          }
          throw badRequest('no_eligible_plots', 'Không có cây trồng chín nào trong tầm quét máy cày.');
        }
      }

      const nextFuel = Math.max(0, tractor.fuel - tierDef.fuelPerSweep);
      const updatedTractor = await tx.query<FarmTractorRow>(
        `UPDATE farm_tractor
            SET fuel = $2,
                last_sweep_at = $3,
                total_sweeps = total_sweeps + 1,
                updated_at = $3
          WHERE farm_id = $1
          RETURNING *`,
        [farm.id, nextFuel, now],
      );

      const xp = await grantFarmXp(tx, farm.id, xpEarned);
      return {
        ok: true as const,
        mode: params.mode,
        bedId: validation.bedId,
        mapKind: validation.mapKind,
        affectedPlots,
        skippedPlots,
        fuelUsed: tierDef.fuelPerSweep,
        fuelRemaining: nextFuel,
        cooldownMs: tierDef.sweepCooldownMs,
        harvestedItems: Array.from(harvestedMap.values()),
        xpEarned,
        siloFullPaused,
        tractor: formatTractorState(updatedTractor.rows[0]!),
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'tractor_sweep',
    plotIndices: result.affectedPlots,
    tractorTier: result.tractor.tier,
    sweepMode: result.mode,
    mapKind: result.mapKind,
    updatedAt: ctx.now().getTime(),
  });
  return result;
}
