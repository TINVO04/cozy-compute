import {
  ANIMALS,
  BEEHIVE_CONFIG,
  CROPS,
  CROP_QUALITIES,
  FARM_FACILITY_TIERS,
  FARM_HELPERS,
  FARM_XP_REWARDS,
  FARM_ZONE_UNLOCKS,
  FERTILIZER_DEFS,
  HELPER_MAX_CONTRACT_STACK_SEC,
  HELPER_SHIFT_DURATION_SEC,
  HELPER_SUPPLY_CONFIG,
  MAX_HELPER_LOGS_STORED,
  ORCHARD_TREES,
  calculateHelperCatchUpPlan,
  getActiveScarecrowQualityBonusPct,
  getBeehiveProgress,
  getFarmPlotMapKind,
  getOrchardTreeProgress,
  getPlotZoneId,
  helperScopeMatchesMap,
  isPlotMoist,
  isValleySubZone,
  rollCropQuality,
  type CropId,
  type CropQuality,
  type FarmHelperId,
  type FarmHelperLogActionType,
  type FarmHelperOfflineReport,
  type FarmHelperScope,
  type FarmHelperSyncResult,
  type FarmHelperTier,
  type OrchardTreeSpecies,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Tx } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import {
  computeEffectiveSprinklerMap,
  computePlotView,
  countApiarySynergyPlots,
  farmIdempotentMutation,
  formatHelperLog,
  formatHelperState,
  getAnimalFeedIntervalMs,
  getOrCreateFarm,
  getWateringCanMoistureSec,
  grantFarmXp,
  parseFacilities,
  parseTools,
  publishFarmDelta,
  putFarmItem,
  recordDiscoveredItem,
  resolveFarmWeatherBuff,
  takeFarmItem,
  type FarmAnimalRow,
  type FarmHelperLogRow,
  type FarmHelperRow,
  type FarmOrchardRow,
  type FarmPlotRow,
  type FarmWarehouseItemRow,
} from './farm-core.js';

interface PendingLogInsert {
  helperId: FarmHelperId;
  actionType: FarmHelperLogActionType;
  targetLabel: string;
  itemId: string | null;
  quantity: number;
  quality: CropQuality | null;
  xpEarned: number;
}

function plotMatchesScope(plotIndex: number, scope: FarmHelperScope): boolean {
  return helperScopeMatchesMap(scope, getFarmPlotMapKind(plotIndex));
}

export async function hireFarmHelper(
  ctx: AppContext,
  userId: string,
  params: { helperId: FarmHelperId; useVoucher?: boolean },
  idempotencyKey: string,
) {
  const def = FARM_HELPERS[params.helperId];
  if (!def) throw badRequest('invalid_helper', 'Loại trợ lý nông trại không tồn tại.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:helpers:hire',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      if (farm.farm_level < def.requiredFarmLevel) {
        throw badRequest(
          'farm_level_required',
          `Cần Nông Trại cấp ${def.requiredFarmLevel} để thuê ${def.name}.`,
        );
      }

      const now = ctx.now();
      const nowMs = now.getTime();
      const existingRes = await tx.query<FarmHelperRow>(
        'SELECT * FROM farm_helpers WHERE farm_id = $1 AND helper_id = $2 FOR UPDATE',
        [farm.id, params.helperId],
      );
      const existing = existingRes.rows[0];
      if (existing && existing.contract_expires_at.getTime() > nowMs) {
        throw badRequest('already_hired', `${def.name} đang trong ca làm việc. Hãy dùng chức năng Gia hạn.`);
      }

      const isFirstInstall = !existing;
      if (isFirstInstall && def.hireRequiresChip) {
        const chipRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, HELPER_SUPPLY_CONFIG.scarecrowChipItemId],
        );
        if (!chipRes.rows[0] || chipRes.rows[0].quantity < 1) {
          throw badRequest(
            'insufficient_chips',
            'Cần 1 Chip Bù Nhìn AI trong Kho Silo để lắp đặt Bù Nhìn Trợ Lý AI.',
          );
        }
        await takeFarmItem(tx, farm.id, HELPER_SUPPLY_CONFIG.scarecrowChipItemId, 1);
      }

      const coinCost = isFirstInstall ? def.hireCostCoin : def.renewCostCoin;
      let paidWithVoucher = false;
      let coinBalance = 0;

      if (params.useVoucher) {
        const vRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, HELPER_SUPPLY_CONFIG.voucherItemId],
        );
        if (!vRes.rows[0] || vRes.rows[0].quantity < 1) {
          throw badRequest('insufficient_voucher', 'Không có Phiếu Hợp Đồng Trợ Lý trong Kho Silo.');
        }
        await takeFarmItem(tx, farm.id, HELPER_SUPPLY_CONFIG.voucherItemId, 1);
        paidWithVoucher = true;
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        coinBalance = Number(balRes.rows[0]?.coin ?? 0);
      } else {
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        if (Number(balRes.rows[0]?.coin ?? 0) < coinCost) {
          throw badRequest('insufficient_funds', 'Không đủ Xu để thuê trợ lý này.');
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -coinCost,
          reason: 'farm_helper_hire',
          referenceId: params.helperId,
          idempotencyKey: `farm:helper:hire:${userId}:${idempotencyKey}`,
          metadata: { helperId: params.helperId, cost: coinCost },
        });
        coinBalance = ledger.balanceAfter;
      }

      const expiresAt = new Date(nowMs + HELPER_SHIFT_DURATION_SEC * 1000);
      let row: FarmHelperRow;
      if (existing) {
        const tier = (existing.tier === 2 || existing.tier === 3 ? existing.tier : 1) as FarmHelperTier;
        const maxEnergy = def.tiers[tier].maxEnergy;
        const updated = await tx.query<FarmHelperRow>(
          `UPDATE farm_helpers
              SET is_active = true,
                  energy = $2,
                  max_energy = $2,
                  contract_expires_at = $3,
                  last_run_at = $4,
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [existing.id, maxEnergy, expiresAt, now],
        );
        row = updated.rows[0]!;
      } else {
        const maxEnergy = def.tiers[1].maxEnergy;
        const inserted = await tx.query<FarmHelperRow>(
          `INSERT INTO farm_helpers (
             farm_id, helper_id, tier, assigned_scope, is_active, energy, max_energy,
             hired_at, contract_expires_at, last_run_at
           )
           VALUES ($1, $2, 1, 'all', true, $3, $3, $4, $5, $4)
           RETURNING *`,
          [farm.id, params.helperId, maxEnergy, now, expiresAt],
        );
        row = inserted.rows[0]!;
      }

      const xpEarned = 20;
      const xp = await grantFarmXp(tx, farm.id, xpEarned, 10);
      return {
        ok: true,
        helper: formatHelperState(row, nowMs),
        paidWithVoucher,
        coinBalance,
        xpEarned,
        level: xp.level,
        leveledUp: xp.leveledUp,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'helper',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function renewFarmHelper(
  ctx: AppContext,
  userId: string,
  params: { helperId: FarmHelperId; useVoucher?: boolean },
  idempotencyKey: string,
) {
  const def = FARM_HELPERS[params.helperId];
  if (!def) throw badRequest('invalid_helper', 'Loại trợ lý nông trại không tồn tại.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:helpers:renew',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const res = await tx.query<FarmHelperRow>(
        'SELECT * FROM farm_helpers WHERE farm_id = $1 AND helper_id = $2 FOR UPDATE',
        [farm.id, params.helperId],
      );
      const row = res.rows[0];
      if (!row) throw notFound('Trợ lý này chưa được thuê.');

      const now = ctx.now();
      const nowMs = now.getTime();
      const tier = (row.tier === 2 || row.tier === 3 ? row.tier : 1) as FarmHelperTier;
      const maxEnergy = def.tiers[tier].maxEnergy;
      const baseMs = Math.max(nowMs, row.contract_expires_at.getTime());
      const maxStackMs = nowMs + HELPER_MAX_CONTRACT_STACK_SEC * 1000;

      if (baseMs >= maxStackMs && row.energy >= maxEnergy) {
        throw badRequest(
          'contract_max_stack',
          'Hợp đồng trợ lý đã đạt giới hạn tối đa 24 giờ và đầy năng lượng.',
        );
      }

      let paidWithVoucher = false;
      let coinBalance = 0;

      if (params.useVoucher) {
        const vRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, HELPER_SUPPLY_CONFIG.voucherItemId],
        );
        if (!vRes.rows[0] || vRes.rows[0].quantity < 1) {
          throw badRequest('insufficient_voucher', 'Không có Phiếu Hợp Đồng Trợ Lý trong Kho Silo.');
        }
        await takeFarmItem(tx, farm.id, HELPER_SUPPLY_CONFIG.voucherItemId, 1);
        paidWithVoucher = true;
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        coinBalance = Number(balRes.rows[0]?.coin ?? 0);
      } else {
        const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
          userId,
        ]);
        if (Number(balRes.rows[0]?.coin ?? 0) < def.renewCostCoin) {
          throw badRequest('insufficient_funds', 'Không đủ Xu để gia hạn hợp đồng trợ lý.');
        }
        const ledger = await postLedger(tx, {
          userId,
          currency: 'coin',
          amount: -def.renewCostCoin,
          reason: 'farm_helper_renew',
          referenceId: params.helperId,
          idempotencyKey: `farm:helper:renew:${userId}:${idempotencyKey}`,
          metadata: { helperId: params.helperId, cost: def.renewCostCoin },
        });
        coinBalance = ledger.balanceAfter;
      }

      const nextExpiresAt = new Date(Math.min(maxStackMs, baseMs + HELPER_SHIFT_DURATION_SEC * 1000));
      const wasExpired = row.contract_expires_at.getTime() <= nowMs;
      const nextLastRunAt = wasExpired ? now : row.last_run_at;

      const updated = await tx.query<FarmHelperRow>(
        `UPDATE farm_helpers
            SET is_active = true,
                energy = $2,
                max_energy = $2,
                contract_expires_at = $3,
                last_run_at = $4,
                updated_at = $5
          WHERE id = $1
          RETURNING *`,
        [row.id, maxEnergy, nextExpiresAt, nextLastRunAt, now],
      );

      return {
        ok: true,
        helper: formatHelperState(updated.rows[0]!, nowMs),
        paidWithVoucher,
        coinBalance,
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'helper',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function upgradeFarmHelper(
  ctx: AppContext,
  userId: string,
  params: { helperId: FarmHelperId },
  idempotencyKey: string,
) {
  const def = FARM_HELPERS[params.helperId];
  if (!def) throw badRequest('invalid_helper', 'Loại trợ lý nông trại không tồn tại.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:helpers:upgrade',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const res = await tx.query<FarmHelperRow>(
        'SELECT * FROM farm_helpers WHERE farm_id = $1 AND helper_id = $2 FOR UPDATE',
        [farm.id, params.helperId],
      );
      const row = res.rows[0];
      if (!row) throw notFound('Hãy thuê trợ lý này trước khi nâng cấp.');
      if (row.tier >= 3) {
        throw badRequest('helper_max_tier', `${def.name} đã đạt cấp tối đa (Lv.3).`);
      }

      const nextTier = (row.tier + 1) as FarmHelperTier;
      const spec = def.tiers[nextTier];

      if (spec.requiredChips > 0) {
        const chipRes = await tx.query<FarmWarehouseItemRow>(
          'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2',
          [farm.id, HELPER_SUPPLY_CONFIG.scarecrowChipItemId],
        );
        if (!chipRes.rows[0] || chipRes.rows[0].quantity < spec.requiredChips) {
          throw badRequest(
            'insufficient_chips',
            `Cần ${spec.requiredChips} Chip Bù Nhìn AI để nâng cấp lên Lv.${nextTier}.`,
          );
        }
        await takeFarmItem(tx, farm.id, HELPER_SUPPLY_CONFIG.scarecrowChipItemId, spec.requiredChips);
      }

      const balRes = await tx.query<{ coin: string }>('SELECT coin FROM balances WHERE user_id = $1', [
        userId,
      ]);
      if (Number(balRes.rows[0]?.coin ?? 0) < spec.upgradeCostCoin) {
        throw badRequest('insufficient_funds', 'Không đủ Xu để nâng cấp trợ lý.');
      }

      const ledger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: -spec.upgradeCostCoin,
        reason: 'farm_helper_upgrade',
        referenceId: `${params.helperId}:lv${nextTier}`,
        idempotencyKey: `farm:helper:upgrade:${userId}:${idempotencyKey}`,
        metadata: { helperId: params.helperId, nextTier, cost: spec.upgradeCostCoin },
      });

      const now = ctx.now();
      const updated = await tx.query<FarmHelperRow>(
        `UPDATE farm_helpers
            SET tier = $2,
                max_energy = $3,
                energy = $3,
                updated_at = $4
          WHERE id = $1
          RETURNING *`,
        [row.id, nextTier, spec.maxEnergy, now],
      );

      const xpEarned = 35;
      const xp = await grantFarmXp(tx, farm.id, xpEarned, 20);
      return {
        ok: true,
        helper: formatHelperState(updated.rows[0]!, now.getTime()),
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
    kind: 'helper',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

export async function assignFarmHelper(
  ctx: AppContext,
  userId: string,
  params: {
    helperId: FarmHelperId;
    isActive?: boolean;
    assignedScope?: FarmHelperScope;
    replantSeedId?: string | null;
  },
  idempotencyKey?: string,
) {
  const def = FARM_HELPERS[params.helperId];
  if (!def) throw badRequest('invalid_helper', 'Loại trợ lý nông trại không tồn tại.');

  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:helpers:assign',
    params,
    async (tx) => {
      const farm = await getOrCreateFarm(tx, userId);
      const res = await tx.query<FarmHelperRow>(
        'SELECT * FROM farm_helpers WHERE farm_id = $1 AND helper_id = $2 FOR UPDATE',
        [farm.id, params.helperId],
      );
      const row = res.rows[0];
      if (!row) throw notFound('Trợ lý này chưa được thuê.');

      let nextReplant = row.replant_seed_id;
      if (params.replantSeedId !== undefined) {
        if (params.replantSeedId === null || params.replantSeedId === '') {
          nextReplant = null;
        } else {
          if (!def.supportsReplantAtLv3 || row.tier < 3) {
            throw badRequest('replant_requires_lv3', 'Tính năng tự gieo lại chỉ mở khóa ở Trợ lý Lv.3.');
          }
          const crop = Object.values(CROPS).find((c) => c.seedItemId === params.replantSeedId);
          if (!crop) throw badRequest('invalid_seed', 'Hạt giống tự gieo không tồn tại.');
          if (farm.farm_level < crop.unlockLevel) {
            throw badRequest(
              'farm_level_required',
              `Cần Nông Trại cấp ${crop.unlockLevel} để tự gieo ${crop.name}.`,
            );
          }
          nextReplant = crop.seedItemId;
        }
      }

      const nextActive = params.isActive !== undefined ? params.isActive : row.is_active;
      const nextScope = params.assignedScope ?? (row.assigned_scope as FarmHelperScope);
      const now = ctx.now();
      // Reset last_run_at when unpausing so paused time cannot retroactively accumulate cycles.
      const nextLastRunAt = !row.is_active && nextActive ? now : row.last_run_at;

      const updated = await tx.query<FarmHelperRow>(
        `UPDATE farm_helpers
            SET is_active = $2,
                assigned_scope = $3,
                replant_seed_id = $4,
                last_run_at = $5,
                updated_at = $6
          WHERE id = $1
          RETURNING *`,
        [row.id, nextActive, nextScope, nextReplant, nextLastRunAt, now],
      );

      return {
        ok: true,
        helper: formatHelperState(updated.rows[0]!, now.getTime()),
      };
    },
  );

  await publishFarmDelta(ctx, {
    ownerId: userId,
    actorId: userId,
    kind: 'helper',
    updatedAt: ctx.now().getTime(),
  });
  return result;
}

async function executeHelperSyncInTx(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  opts: { saveOfflineReport?: boolean } = {},
): Promise<
  FarmHelperSyncResult & {
    ok: true;
    level: number;
    leveledUp: boolean;
    touchedPlotIndices: number[];
    activeHelperIds: FarmHelperId[];
    offlineReport: FarmHelperOfflineReport | null;
  }
> {
  const weatherBuff = await resolveFarmWeatherBuff(ctx);
  const farm = await getOrCreateFarm(tx, userId);
  const now = ctx.now();
  const nowMs = now.getTime();

  const helpersRes = await tx.query<FarmHelperRow>(
    'SELECT * FROM farm_helpers WHERE farm_id = $1 ORDER BY helper_id ASC FOR UPDATE',
    [farm.id],
  );

  if (helpersRes.rows.length === 0) {
    const logsRes = await tx.query<FarmHelperLogRow>(
      'SELECT * FROM farm_helper_logs WHERE farm_id = $1 ORDER BY created_at DESC LIMIT $2',
      [farm.id, MAX_HELPER_LOGS_STORED],
    );
    return {
      ok: true as const,
      syncedActions: 0,
      wateredPlots: 0,
      harvestedPlots: 0,
      replantedPlots: 0,
      animalActions: 0,
      orchardActions: 0,
      beehiveActions: 0,
      collectedItems: [],
      xpEarned: 0,
      siloFullPaused: false,
      helpers: [],
      logs: logsRes.rows.map(formatHelperLog),
      level: farm.farm_level,
      leveledUp: false,
      touchedPlotIndices: [],
      activeHelperIds: [],
      offlineReport: null,
    };
  }

  const plotsRes = await tx.query<FarmPlotRow>(
    'SELECT * FROM farm_plots WHERE farm_id = $1 ORDER BY plot_index ASC FOR UPDATE',
    [farm.id],
  );
  const animalsRes = await tx.query<FarmAnimalRow>(
    'SELECT * FROM farm_animals WHERE farm_id = $1 ORDER BY created_at ASC FOR UPDATE',
    [farm.id],
  );
  const orchardRes = await tx.query<FarmOrchardRow>(
    'SELECT * FROM farm_orchard_trees WHERE farm_id = $1 ORDER BY kind ASC, slot_index ASC FOR UPDATE',
    [farm.id],
  );
  const warehouseRowsRes = await tx.query<FarmWarehouseItemRow>(
    'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 FOR UPDATE',
    [farm.id],
  );

  const tools = parseTools(farm.tools);
  const facilities = parseFacilities(farm.facilities, farm.warehouse_capacity);
  const moistureSec = getWateringCanMoistureSec(tools);
  const sprinklerMap = computeEffectiveSprinklerMap(plotsRes.rows);

  const formattedInitialHelpers = helpersRes.rows.map((h) => formatHelperState(h, nowMs));
  const scarecrowQualityBonusPct = getActiveScarecrowQualityBonusPct(formattedInitialHelpers, nowMs);

  const plots = plotsRes.rows;
  const animals = animalsRes.rows;
  const orchards = orchardRes.rows;

  const stockByItem = new Map<string, number>();
  let warehouseUsed = 0;
  for (const w of warehouseRowsRes.rows) {
    warehouseUsed += w.quantity;
    stockByItem.set(w.item_id, w.quantity);
  }
  let remainingSilo = Math.max(0, farm.warehouse_capacity - warehouseUsed);

  const collectedAgg = new Map<string, { itemId: string; quality: CropQuality; quantity: number }>();
  const recordCollected = (itemId: string, quality: CropQuality, quantity: number) => {
    const key = `${itemId}:${quality}`;
    const prev = collectedAgg.get(key);
    if (prev) prev.quantity += quantity;
    else collectedAgg.set(key, { itemId, quality, quantity });
  };

  const pendingLogs: Array<PendingLogInsert & { at: Date }> = [];
  const touchedPlots = new Set<number>();
  const activeHelperSet = new Set<FarmHelperId>();
  let syncedActions = 0;
  let wateredPlots = 0;
  let harvestedPlots = 0;
  let replantedPlots = 0;
  let fedAnimals = 0;
  let collectedAnimals = 0;
  let animalActions = 0;
  let orchardActions = 0;
  let beehiveActions = 0;
  let totalXp = 0;
  let siloFullPaused = false;
  let loggedSiloFull = false;

  const addSiloFullPauseLog = (helperId: FarmHelperId, at: Date) => {
    siloFullPaused = true;
    if (!loggedSiloFull) {
      loggedSiloFull = true;
      pendingLogs.push({
        helperId,
        actionType: 'silo_full_pause',
        targetLabel: 'Kho Silo đã đầy — trợ lý tạm dừng thu hoạch',
        itemId: null,
        quantity: 0,
        quality: null,
        xpEarned: 0,
        at,
      });
    }
  };

  const tryWaterPlot = async (
    helperId: FarmHelperId,
    plot: FarmPlotRow,
    cycleMs: number,
  ): Promise<boolean> => {
    if (!plot.is_unlocked || !plot.crop_id) return false;
    const zoneDef = FARM_ZONE_UNLOCKS[getPlotZoneId(plot.plot_index)];
    const autoMoist =
      zoneDef.autoMoisture ||
      (sprinklerMap.get(plot.plot_index) ?? 0) > 0 ||
      (!zoneDef.weatherProof && weatherBuff.autoWatersOutdoor);
    if (autoMoist || isPlotMoist(plot.watered_at, cycleMs, moistureSec)) return false;

    // Don't waste water on already-mature crops
    const prevView = computePlotView(
      plot,
      sprinklerMap.get(plot.plot_index) ?? 0,
      tools,
      facilities,
      weatherBuff,
      cycleMs,
    );
    if (prevView.dto.growthStage === 'mature') return false;

    const cycleDate = new Date(cycleMs);
    await tx.query(
      `UPDATE farm_plots
          SET watered_at = $2,
              is_tilled = true,
              last_watered_by = $3,
              growth_accumulated_sec = $4,
              growth_updated_at = $2,
              updated_at = $2
        WHERE id = $1`,
      [plot.id, cycleDate, userId, prevView.accumulatedBaseSec],
    );
    plot.watered_at = cycleDate;
    plot.is_tilled = true;
    plot.growth_accumulated_sec = prevView.accumulatedBaseSec;
    plot.growth_updated_at = cycleDate;

    const xp = FARM_XP_REWARDS.water;
    wateredPlots++;
    syncedActions++;
    totalXp += xp;
    touchedPlots.add(plot.plot_index);
    activeHelperSet.add(helperId);
    pendingLogs.push({
      helperId,
      actionType: 'water_plot',
      targetLabel: `Tưới ô #${plot.plot_index + 1}`,
      itemId: null,
      quantity: 1,
      quality: null,
      xpEarned: xp,
      at: cycleDate,
    });
    return true;
  };

  const tryHarvestPlot = async (
    helperRow: FarmHelperRow,
    helperId: FarmHelperId,
    plot: FarmPlotRow,
    cycleMs: number,
  ): Promise<'done' | 'skip' | 'silo_full'> => {
    if (!plot.is_unlocked || !plot.crop_id) return 'skip';
    const view = computePlotView(
      plot,
      sprinklerMap.get(plot.plot_index) ?? 0,
      tools,
      facilities,
      weatherBuff,
      cycleMs,
    );
    if (view.dto.growthStage !== 'mature') return 'skip';
    const cropDef = CROPS[plot.crop_id as CropId];
    if (!cropDef) return 'skip';

    const cycleDate = new Date(cycleMs);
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

    if (remainingSilo < yieldQty) {
      addSiloFullPauseLog(helperId, cycleDate);
      return 'silo_full';
    }

    const quality = rollCropQuality(ctx.rng, {
      isMoist: wasMoist,
      fertilizerType: fertType,
      farmLevel: farm.farm_level,
      zoneQualityBonusPct: view.zoneQualityBonusPct,
      sprinklerTier: view.effectiveSprinklerTier,
      scarecrowQualityBonusPct,
    });

    await putFarmItem(tx, farm.id, cropDef.harvestItemId, yieldQty, 'crop', quality);
    await recordDiscoveredItem(tx, farm.id, cropDef.harvestItemId);
    remainingSilo -= yieldQty;
    stockByItem.set(cropDef.harvestItemId, (stockByItem.get(cropDef.harvestItemId) ?? 0) + yieldQty);

    await tx.query(
      `UPDATE farm_plots
          SET crop_id = NULL,
              planted_at = NULL,
              watered_at = NULL,
              is_fertilized = false,
              fertilizer_type = NULL,
              growth_stage = 'empty',
              crop_quality = NULL,
              growth_accumulated_sec = 0,
              growth_updated_at = NULL,
              updated_at = $2
        WHERE id = $1`,
      [plot.id, cycleDate],
    );
    plot.crop_id = null;
    plot.planted_at = null;
    plot.watered_at = null;
    plot.is_fertilized = false;
    plot.fertilizer_type = null;
    plot.growth_stage = 'empty';
    plot.crop_quality = null;
    plot.growth_accumulated_sec = 0;
    plot.growth_updated_at = null;

    const xp = cropDef.harvestXp + CROP_QUALITIES[quality].xpBonus;
    harvestedPlots++;
    syncedActions++;
    totalXp += xp;
    touchedPlots.add(plot.plot_index);
    activeHelperSet.add(helperId);
    recordCollected(cropDef.harvestItemId, quality, yieldQty);
    pendingLogs.push({
      helperId,
      actionType: 'harvest_plot',
      targetLabel: `Thu hoạch ô #${plot.plot_index + 1}`,
      itemId: cropDef.harvestItemId,
      quantity: yieldQty,
      quality,
      xpEarned: xp,
      at: cycleDate,
    });

    // Lv3 Harvester optional auto-replant if configured & seed in stock & zone compatible
    if (
      helperId === 'helper_harvester' &&
      helperRow.tier >= 3 &&
      helperRow.replant_seed_id &&
      (stockByItem.get(helperRow.replant_seed_id) ?? 0) >= 1
    ) {
      const replantCrop = Object.values(CROPS).find((c) => c.seedItemId === helperRow.replant_seed_id);
      const plotZone = getPlotZoneId(plot.plot_index);
      const zoneCompatible =
        replantCrop &&
        farm.farm_level >= replantCrop.unlockLevel &&
        (!replantCrop.greenhouseOnly || plotZone === 'greenhouse') &&
        (!replantCrop.valleyOnly || isValleySubZone(plotZone));

      if (zoneCompatible && replantCrop) {
        await takeFarmItem(tx, farm.id, replantCrop.seedItemId, 1);
        stockByItem.set(replantCrop.seedItemId, (stockByItem.get(replantCrop.seedItemId) ?? 1) - 1);
        remainingSilo += 1;
        await tx.query(
          `UPDATE farm_plots
              SET crop_id = $2,
                  planted_at = $3,
                  watered_at = NULL,
                  growth_stage = 'seed',
                  is_tilled = true,
                  growth_accumulated_sec = 0,
                  growth_updated_at = $3,
                  updated_at = $3
            WHERE id = $1`,
          [plot.id, replantCrop.id, cycleDate],
        );
        plot.crop_id = replantCrop.id;
        plot.planted_at = cycleDate;
        plot.watered_at = null;
        plot.growth_stage = 'seed';
        plot.is_tilled = true;
        plot.growth_accumulated_sec = 0;
        plot.growth_updated_at = cycleDate;

        replantedPlots++;
        syncedActions++;
        totalXp += FARM_XP_REWARDS.plant;
        pendingLogs.push({
          helperId,
          actionType: 'replant_plot',
          targetLabel: `Gieo lại ô #${plot.plot_index + 1}`,
          itemId: replantCrop.seedItemId,
          quantity: 1,
          quality: null,
          xpEarned: FARM_XP_REWARDS.plant,
          at: cycleDate,
        });
      }
    }

    return 'done';
  };

  // Correct priority: Harvester harvests & replants FIRST so Waterer waters freshly replanted crops!
  const HELPER_RUN_PRIORITY: Record<string, number> = {
    helper_harvester: 1,
    helper_waterer: 2,
    helper_rancher: 3,
    helper_botanist: 4,
    ai_scarecrow: 5,
  };

  interface HelperRuntimeState {
    row: FarmHelperRow;
    helperId: FarmHelperId;
    scope: FarmHelperScope;
    plan: ReturnType<typeof calculateHelperCatchUpPlan>;
    energy: number;
    tasksDelta: number;
  }

  interface ScheduledTick {
    timeMs: number;
    priority: number;
    state: HelperRuntimeState;
  }

  const helperStates: HelperRuntimeState[] = [];
  const timeline: ScheduledTick[] = [];
  let maxElapsedMs = 0;

  for (const helperRow of helpersRes.rows) {
    const helperId = helperRow.helper_id as FarmHelperId;
    const def = FARM_HELPERS[helperId];
    if (!def) continue;
    const tier = (helperRow.tier === 2 || helperRow.tier === 3 ? helperRow.tier : 1) as FarmHelperTier;
    const scope = (
      helperRow.assigned_scope === 'farm' || helperRow.assigned_scope === 'valley'
        ? helperRow.assigned_scope
        : 'all'
    ) as FarmHelperScope;

    const lastRunMs = helperRow.last_run_at.getTime();
    const plan = calculateHelperCatchUpPlan({
      helperId,
      tier,
      isActive: helperRow.is_active,
      energy: helperRow.energy,
      contractExpiresAtMs: helperRow.contract_expires_at.getTime(),
      lastRunAtMs: lastRunMs,
      nowMs,
    });
    if (plan.rawCycles <= 0) continue;

    const st: HelperRuntimeState = {
      row: helperRow,
      helperId,
      scope,
      plan,
      energy: helperRow.energy,
      tasksDelta: 0,
    };
    helperStates.push(st);
    const intervalMs = plan.cycleIntervalSec * 1000;
    const elapsedSpan = Math.max(0, plan.nextLastRunAtMs - lastRunMs);
    if (elapsedSpan > maxElapsedMs) maxElapsedMs = elapsedSpan;

    // Schedule chronological virtual ticks up to executableCycles across the elapsed window
    const stepStride =
      plan.rawCycles > plan.executableCycles && plan.executableCycles > 0
        ? plan.rawCycles / plan.executableCycles
        : 1;
    for (let c = 0; c < plan.executableCycles; c++) {
      const cycleIndex = Math.min(plan.rawCycles, Math.floor((c + 1) * stepStride));
      const tickMs = Math.min(nowMs, lastRunMs + cycleIndex * intervalMs);
      timeline.push({
        timeMs: tickMs,
        priority: HELPER_RUN_PRIORITY[helperId] ?? 99,
        state: st,
      });
    }
  }

  timeline.sort((a, b) => a.timeMs - b.timeMs || a.priority - b.priority);

  for (const tick of timeline) {
    const { state, timeMs: cycleMs } = tick;
    const { row: helperRow, helperId, scope, plan } = state;
    if (state.energy < plan.energyPerCycle) continue;

    const cycleDate = new Date(cycleMs);
    let budget = plan.actionsPerCycle;
    let cycleActions = 0;

    if (helperId === 'helper_harvester') {
      for (const plot of plots) {
        if (budget <= 0) break;
        if (!plotMatchesScope(plot.plot_index, scope)) continue;
        const status = await tryHarvestPlot(helperRow, helperId, plot, cycleMs);
        if (status === 'done') {
          budget--;
          cycleActions++;
        } else if (status === 'silo_full') {
          break;
        }
      }
    } else if (helperId === 'helper_waterer') {
      for (const plot of plots) {
        if (budget <= 0) break;
        if (!plotMatchesScope(plot.plot_index, scope)) continue;
        if (await tryWaterPlot(helperId, plot, cycleMs)) {
          budget--;
          cycleActions++;
        }
      }
    } else if (helperId === 'helper_rancher') {
      // Rancher operates on main-farm barns unless scoped exclusively to 'valley'
      if (scope !== 'valley') {
        for (const animal of animals) {
          if (budget <= 0) break;
          const aDef = Object.values(ANIMALS).find((a) => a.type === animal.animal_type);
          if (!aDef) continue;

          const intervalMs = getAnimalFeedIntervalMs(animal.animal_type, facilities);
          const isFedPending = Boolean(
            animal.fed_at && (!animal.last_yield_at || animal.last_yield_at < animal.fed_at),
          );
          const yieldReady = Boolean(
            isFedPending && animal.fed_at && cycleMs - animal.fed_at.getTime() >= intervalMs,
          );

          if (yieldReady && budget > 0) {
            const housingLevel = aDef.housingKind === 'coop' ? facilities.coop : facilities.barn;
            const housingTier = FARM_FACILITY_TIERS[aDef.housingKind].find((t) => t.level === housingLevel);
            const qualityBonusPct =
              (housingTier?.qualityBonusPct ?? 0) +
              (animal.happiness >= 90 ? 15 : animal.happiness >= 75 ? 6 : 0) +
              Math.min(10, Math.floor((animal.affection_xp ?? 0) / 30));

            const quality: CropQuality =
              animal.happiness >= 80
                ? rollCropQuality(ctx.rng, {
                    isMoist: true,
                    farmLevel: farm.farm_level,
                    zoneQualityBonusPct: qualityBonusPct,
                    scarecrowQualityBonusPct,
                  })
                : 'normal';
            const qty =
              animal.happiness >= 95 && (animal.affection_xp ?? 0) >= 50 && ctx.rng() < 0.35 ? 2 : 1;

            if (remainingSilo < qty) {
              addSiloFullPauseLog(helperId, cycleDate);
            } else {
              await putFarmItem(tx, farm.id, aDef.yieldItemId, qty, 'animal_product', quality);
              await recordDiscoveredItem(tx, farm.id, aDef.yieldItemId);
              remainingSilo -= qty;
              stockByItem.set(aDef.yieldItemId, (stockByItem.get(aDef.yieldItemId) ?? 0) + qty);
              await tx.query('UPDATE farm_animals SET last_yield_at = $2, updated_at = $2 WHERE id = $1', [
                animal.id,
                cycleDate,
              ]);
              animal.last_yield_at = cycleDate;

              const xp = FARM_XP_REWARDS.collectAnimal + CROP_QUALITIES[quality].xpBonus;
              collectedAnimals++;
              animalActions++;
              syncedActions++;
              cycleActions++;
              budget--;
              totalXp += xp;
              activeHelperSet.add(helperId);
              recordCollected(aDef.yieldItemId, quality, qty);
              pendingLogs.push({
                helperId,
                actionType: 'collect_animal',
                targetLabel: `Thu sản phẩm ${animal.name || aDef.name}`,
                itemId: aDef.yieldItemId,
                quantity: qty,
                quality,
                xpEarned: xp,
                at: cycleDate,
              });
            }
          }

          // Auto-feed hungry animal if feed exists in Silo
          const nowHungry = !(
            animal.fed_at &&
            (!animal.last_yield_at || animal.last_yield_at < animal.fed_at)
          );
          if (nowHungry && budget > 0 && (stockByItem.get(aDef.feedItemId) ?? 0) >= 1) {
            await takeFarmItem(tx, farm.id, aDef.feedItemId, 1);
            stockByItem.set(aDef.feedItemId, (stockByItem.get(aDef.feedItemId) ?? 1) - 1);
            remainingSilo += 1;
            const nextHappiness = Math.min(100, animal.happiness + aDef.happinessBoost);
            await tx.query(
              'UPDATE farm_animals SET happiness = $2, fed_at = $3, updated_at = $3 WHERE id = $1',
              [animal.id, nextHappiness, cycleDate],
            );
            animal.happiness = nextHappiness;
            animal.fed_at = cycleDate;

            const xp = FARM_XP_REWARDS.feedAnimal;
            fedAnimals++;
            animalActions++;
            syncedActions++;
            cycleActions++;
            budget--;
            totalXp += xp;
            activeHelperSet.add(helperId);
            pendingLogs.push({
              helperId,
              actionType: 'feed_animal',
              targetLabel: `Cho ${animal.name || aDef.name} ăn`,
              itemId: aDef.feedItemId,
              quantity: 1,
              quality: null,
              xpEarned: xp,
              at: cycleDate,
            });
          }

          // Auto-pet off cooldown
          const canPet =
            !animal.petted_at || cycleMs - animal.petted_at.getTime() >= aDef.petCooldownSec * 1000;
          if (canPet && budget > 0) {
            const nextHappiness = Math.min(100, animal.happiness + aDef.petHappinessBoost);
            const nextAffection = (animal.affection_xp ?? 0) + 15;
            await tx.query(
              'UPDATE farm_animals SET happiness = $2, affection_xp = $3, petted_at = $4, updated_at = $4 WHERE id = $1',
              [animal.id, nextHappiness, nextAffection, cycleDate],
            );
            animal.happiness = nextHappiness;
            animal.affection_xp = nextAffection;
            animal.petted_at = cycleDate;

            const xp = FARM_XP_REWARDS.petAnimal;
            animalActions++;
            syncedActions++;
            cycleActions++;
            budget--;
            totalXp += xp;
            activeHelperSet.add(helperId);
            pendingLogs.push({
              helperId,
              actionType: 'pet_animal',
              targetLabel: `Chăm sóc ${animal.name || aDef.name}`,
              itemId: null,
              quantity: 1,
              quality: null,
              xpEarned: xp,
              at: cycleDate,
            });
          }
        }
      }
    } else if (helperId === 'helper_botanist') {
      // 1. Harvest main-farm orchard trees & beehives (respects scope !== 'valley', single synergy computation)
      if (scope !== 'valley') {
        let cachedSynergyPlots: number | null = null;
        for (const o of orchards) {
          if (budget <= 0) break;
          if (o.kind === 'orchard_tree') {
            const tDef = ORCHARD_TREES[o.species_id as OrchardTreeSpecies];
            if (!tDef) continue;
            const prog = getOrchardTreeProgress(o.planted_at, o.last_harvest_at, tDef, cycleMs);
            if (!prog.readyToHarvest) continue;
            const span = Math.max(0, tDef.yieldMax - tDef.yieldMin);
            const qty = tDef.yieldMin + (span > 0 ? Math.floor(ctx.rng() * (span + 1)) : 0);
            if (remainingSilo < qty) {
              addSiloFullPauseLog(helperId, cycleDate);
              continue;
            }
            const quality = rollCropQuality(ctx.rng, {
              isMoist: true,
              farmLevel: farm.farm_level,
              zoneQualityBonusPct: FARM_ZONE_UNLOCKS.orchard_grove.qualityBonusPct,
              scarecrowQualityBonusPct,
            });
            await putFarmItem(tx, farm.id, tDef.harvestItemId, qty, 'orchard', quality);
            await recordDiscoveredItem(tx, farm.id, tDef.harvestItemId);
            remainingSilo -= qty;
            await tx.query(
              'UPDATE farm_orchard_trees SET last_harvest_at = $2, updated_at = $2 WHERE id = $1',
              [o.id, cycleDate],
            );
            o.last_harvest_at = cycleDate;

            const xp = tDef.harvestXp + CROP_QUALITIES[quality].xpBonus;
            orchardActions++;
            syncedActions++;
            cycleActions++;
            budget--;
            totalXp += xp;
            activeHelperSet.add(helperId);
            recordCollected(tDef.harvestItemId, quality, qty);
            pendingLogs.push({
              helperId,
              actionType: 'harvest_orchard',
              targetLabel: `Hái ${tDef.name} (Ô #${o.slot_index + 1})`,
              itemId: tDef.harvestItemId,
              quantity: qty,
              quality,
              xpEarned: xp,
              at: cycleDate,
            });
          } else if (o.kind === 'beehive') {
            if (cachedSynergyPlots === null) {
              const computedPlots = plots.map((p) =>
                computePlotView(
                  p,
                  sprinklerMap.get(p.plot_index) ?? 0,
                  tools,
                  facilities,
                  weatherBuff,
                  cycleMs,
                ),
              );
              cachedSynergyPlots = countApiarySynergyPlots(computedPlots);
            }
            const prog = getBeehiveProgress(o.planted_at, o.last_harvest_at, cachedSynergyPlots, cycleMs);
            if (!prog.readyToHarvest) continue;
            if (remainingSilo < 1) {
              addSiloFullPauseLog(helperId, cycleDate);
              continue;
            }
            const quality = rollCropQuality(ctx.rng, {
              isMoist: true,
              farmLevel: farm.farm_level,
              zoneQualityBonusPct:
                FARM_ZONE_UNLOCKS.orchard_grove.qualityBonusPct + (prog.synergyActive ? 10 : 0),
              scarecrowQualityBonusPct,
            });
            await putFarmItem(tx, farm.id, prog.outputItemId, 1, 'animal_product', quality);
            await recordDiscoveredItem(tx, farm.id, prog.outputItemId);
            remainingSilo -= 1;
            await tx.query(
              'UPDATE farm_orchard_trees SET last_harvest_at = $2, updated_at = $2 WHERE id = $1',
              [o.id, cycleDate],
            );
            o.last_harvest_at = cycleDate;

            const xp = BEEHIVE_CONFIG.harvestXp + CROP_QUALITIES[quality].xpBonus;
            beehiveActions++;
            syncedActions++;
            cycleActions++;
            budget--;
            totalXp += xp;
            activeHelperSet.add(helperId);
            recordCollected(prog.outputItemId, quality, 1);
            pendingLogs.push({
              helperId,
              actionType: 'harvest_beehive',
              targetLabel: `Thu mật thùng ong #${o.slot_index + 1}`,
              itemId: prog.outputItemId,
              quantity: 1,
              quality,
              xpEarned: xp,
              at: cycleDate,
            });
          }
        }
      }
      // 2. Water dry valley flowers with remaining budget (respects scope !== 'farm')
      if (scope !== 'farm') {
        for (const plot of plots) {
          if (budget <= 0) break;
          if (getFarmPlotMapKind(plot.plot_index) !== 'farm_valley') continue;
          if (await tryWaterPlot(helperId, plot, cycleMs)) {
            budget--;
            cycleActions++;
          }
        }
      }
    } else if (helperId === 'ai_scarecrow') {
      // Smart AI Scarecrow harvests mature plots first, then waters dry plots in scope
      for (const plot of plots) {
        if (budget <= 0) break;
        if (!plotMatchesScope(plot.plot_index, scope)) continue;
        const status = await tryHarvestPlot(helperRow, helperId, plot, cycleMs);
        if (status === 'done') {
          budget--;
          cycleActions++;
        } else if (status === 'silo_full') {
          break;
        }
      }
      for (const plot of plots) {
        if (budget <= 0) break;
        if (!plotMatchesScope(plot.plot_index, scope)) continue;
        if (await tryWaterPlot(helperId, plot, cycleMs)) {
          budget--;
          cycleActions++;
        }
      }
    }

    if (cycleActions > 0) {
      state.energy = Math.max(0, state.energy - plan.energyPerCycle);
      state.tasksDelta += cycleActions;
    }
  }

  for (const st of helperStates) {
    const nextLastRun = new Date(st.plan.nextLastRunAtMs);
    await tx.query(
      `UPDATE farm_helpers
          SET energy = $2,
              last_run_at = $3,
              tasks_completed = tasks_completed + $4,
              updated_at = $5
        WHERE id = $1`,
      [st.row.id, st.energy, nextLastRun, st.tasksDelta, now],
    );
    st.row.energy = st.energy;
    st.row.last_run_at = nextLastRun;
    st.row.tasks_completed += st.tasksDelta;
  }

  // Persist new helper logs (capped to latest 50 per farm)
  if (pendingLogs.length > 0) {
    const boundedNew = pendingLogs.slice(-MAX_HELPER_LOGS_STORED);
    for (const log of boundedNew) {
      await tx.query(
        `INSERT INTO farm_helper_logs (
           farm_id, helper_id, action_type, target_label, item_id, quantity, quality, xp_earned, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          farm.id,
          log.helperId,
          log.actionType,
          log.targetLabel,
          log.itemId,
          log.quantity,
          log.quality,
          log.xpEarned,
          log.at,
        ],
      );
    }
    await tx.query(
      `DELETE FROM farm_helper_logs
        WHERE id IN (
          SELECT id FROM farm_helper_logs
           WHERE farm_id = $1
           ORDER BY created_at DESC, id DESC
           OFFSET $2
        )`,
      [farm.id, MAX_HELPER_LOGS_STORED],
    );
  }

  const xp = await grantFarmXp(tx, farm.id, totalXp);

  let offlineReport: FarmHelperOfflineReport | null = null;
  const elapsedMinutes = Math.max(1, Math.round(maxElapsedMs / 60_000));
  if (opts.saveOfflineReport && syncedActions > 0 && elapsedMinutes >= 2) {
    const itemTotals = new Map<string, number>();
    for (const c of collectedAgg.values()) {
      itemTotals.set(c.itemId, (itemTotals.get(c.itemId) ?? 0) + c.quantity);
    }
    offlineReport = {
      syncedAt: now.toISOString(),
      elapsedMinutes,
      totalActions: syncedActions,
      wateredPlots,
      harvestedPlots,
      replantedPlots,
      fedAnimals,
      collectedAnimals,
      harvestedOrchards: orchardActions,
      harvestedBeehives: beehiveActions,
      xpEarned: totalXp,
      itemsSummary: Array.from(itemTotals.entries()).map(([itemId, quantity]) => ({ itemId, quantity })),
      siloFullPaused,
    };
    await tx.query('UPDATE farms SET last_offline_report = $2::jsonb, updated_at = now() WHERE id = $1', [
      farm.id,
      JSON.stringify(offlineReport),
    ]);
  }

  const finalLogsRes = await tx.query<FarmHelperLogRow>(
    'SELECT * FROM farm_helper_logs WHERE farm_id = $1 ORDER BY created_at DESC LIMIT $2',
    [farm.id, MAX_HELPER_LOGS_STORED],
  );

  return {
    ok: true as const,
    syncedActions,
    wateredPlots,
    harvestedPlots,
    replantedPlots,
    animalActions,
    orchardActions,
    beehiveActions,
    collectedItems: Array.from(collectedAgg.values()),
    xpEarned: totalXp,
    siloFullPaused,
    helpers: helpersRes.rows.map((h) => formatHelperState(h, nowMs)),
    logs: finalLogsRes.rows.map(formatHelperLog),
    level: xp.level,
    leveledUp: xp.leveledUp,
    touchedPlotIndices: Array.from(touchedPlots),
    activeHelperIds: Array.from(activeHelperSet),
    offlineReport,
  };
}

export async function syncFarmHelpers(
  ctx: AppContext,
  userId: string,
  idempotencyKey: string,
): Promise<FarmHelperSyncResult & { ok: true; level: number; leveledUp: boolean }> {
  const result = await farmIdempotentMutation(
    ctx,
    userId,
    userId,
    idempotencyKey,
    'farm:helpers:sync',
    { op: 'sync' },
    (tx) => executeHelperSyncInTx(ctx, tx, userId, { saveOfflineReport: false }),
  );

  if (result.syncedActions > 0) {
    await publishFarmDelta(ctx, {
      ownerId: userId,
      actorId: userId,
      kind: 'helper',
      plotIndices: result.touchedPlotIndices,
      helperId: result.activeHelperIds[0],
      message: `Trợ lý vừa hoàn thành ${result.syncedActions} công việc tại nông trại!`,
      updatedAt: ctx.now().getTime(),
    });
  }
  return result;
}

/**
 * Automatic non-idempotent helper execution triggered seamlessly on farm login (offline catch-up)
 * AND periodically by BaseFarmRoom while the owner is online (real-time working helpers!).
 * Throttled via Redis lock so concurrent requests never double-execute.
 */
export async function runAutoFarmHelpers(
  ctx: AppContext,
  ownerId: string,
  opts: { source: 'offline_login' | 'online_tick' },
): Promise<{ syncedActions: number; offlineReport: FarmHelperOfflineReport | null }> {
  const throttleKey = `farm:helper:auto:${ownerId}`;
  const acquired = await ctx.redis.set(throttleKey, '1', 'EX', 12, 'NX');
  if (!acquired) return { syncedActions: 0, offlineReport: null };

  const result = await withTx(ctx.db, async (tx) => {
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext('farm:' || $1))`, [ownerId]);
    return executeHelperSyncInTx(ctx, tx, ownerId, {
      saveOfflineReport: opts.source === 'offline_login',
    });
  });

  if (result.syncedActions > 0) {
    const firstHelper = result.activeHelperIds[0];
    const helperName = firstHelper ? (FARM_HELPERS[firstHelper]?.name ?? 'Trợ lý') : 'Trợ lý';
    await publishFarmDelta(ctx, {
      ownerId,
      actorId: ownerId,
      kind: 'helper',
      plotIndices: result.touchedPlotIndices,
      helperId: firstHelper,
      message:
        opts.source === 'online_tick'
          ? `${helperName} vừa hoàn thành ${result.syncedActions} việc tại vườn!`
          : undefined,
      updatedAt: ctx.now().getTime(),
    });
  }
  return { syncedActions: result.syncedActions, offlineReport: result.offlineReport };
}

export async function dismissOfflineHelperReport(ctx: AppContext, userId: string): Promise<{ ok: true }> {
  await ctx.db.query('UPDATE farms SET last_offline_report = NULL, updated_at = now() WHERE user_id = $1', [
    userId,
  ]);
  return { ok: true };
}
