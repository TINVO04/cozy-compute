import {
  ANIMALS,
  BEEHIVE_CONFIG,
  CROPS,
  FARM_COOP_FAME_DAILY_CAP,
  FARM_FACILITY_TIERS,
  FARM_PLOT_CONFIGS,
  FARM_PREFERRED_ZONE_QUALITY_BONUS_PCT,
  FARM_STARTER_KIT,
  FARM_TOOL_TIERS,
  FARM_ZONE_UNLOCKS,
  MAX_FARM_LEVEL,
  ORCHARD_TREES,
  POND_FISHES,
  TRACTOR_TIERS,
  WAREHOUSE_UPGRADE_TIERS,
  calculatePondFishWeight,
  generateDailyFarmOrders,
  getActiveScarecrowQualityBonusPct,
  getCropAccumulatedBaseSec,
  getCropGrowthProgress,
  getFarmItemMeta,
  getFarmLevelProgress,
  getFarmPlotBed,
  getPlotState,
  getPlotUnlockPrice,
  getPlotZoneId,
  getPondFishStage,
  getWarehouseTabForItem,
  getWateringCanMaxCharges,
  getWeatherFarmBuff,
  isFarmShopBuyableItem,
  isPlotMoist,
  vietnamDayString,
  type ActiveTractorTier,
  type CropGrowthStage,
  type CropId,
  type CropQuality,
  type FarmFacilityLevels,
  type FarmHelperId,
  type FarmHelperLogActionType,
  type FarmHelperLogEntry,
  type FarmHelperOfflineReport,
  type FarmHelperScope,
  type FarmHelperState,
  type FarmHelperTier,
  type FarmMapKind,
  type FarmOrderItemReq,
  type FarmPlotState,
  type FarmStateDelta,
  type FarmSubZoneId,
  type FarmToolLevels,
  type FarmTractorState,
  type FarmWeatherBuff,
  type FertilizerType,
  type PondFishSpecies,
  type SprinklerTier,
  type TractorTier,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable, type Tx } from '../db.js';
import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import { worldWeather } from './weather.js';

export type FarmDbCategory = 'crop' | 'animal_product' | 'seed' | 'supply' | 'artisan' | 'orchard';

export interface FarmRecord {
  id: string;
  user_id: string;
  password_hash: string | null;
  is_public: boolean;
  warehouse_capacity: number;
  created_at: Date;
  updated_at: Date;
  access_version: string;
  farm_level: number;
  farm_xp: number;
  farm_reputation: number;
  unlocked_zones: string[] | null;
  tools: Record<string, unknown> | null;
  facilities: Record<string, unknown> | null;
  discovered_items: string[] | null;
  tutorial_step?: number;
  tutorial_claimed_steps?: number[] | null;
  watering_can_charges?: number;
  daily_order_reroll_date?: Date | string | null;
  daily_order_reroll_count?: number;
  last_offline_report?: FarmHelperOfflineReport | null;
}

export interface FarmPlotRow {
  id: string;
  farm_id: string;
  plot_index: number;
  zone_id: string;
  is_unlocked: boolean;
  unlock_price: number;
  crop_id: string | null;
  planted_at: Date | null;
  watered_at: Date | null;
  is_fertilized: boolean;
  fertilizer_type: string | null;
  sprinkler_tier: number;
  watered_bonus_sec: number;
  crop_quality: string | null;
  last_watered_by: string | null;
  growth_stage: string;
  is_tilled: boolean;
  growth_accumulated_sec?: number | string | null;
  growth_updated_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface FarmAnimalRow {
  id: string;
  farm_id: string;
  animal_type: string;
  name: string;
  zone_id: string;
  fed_at: Date | null;
  petted_at: Date | null;
  happiness: number;
  affection_xp: number;
  last_yield_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface FarmWarehouseItemRow {
  id: string;
  farm_id: string;
  item_id: string;
  category: FarmDbCategory;
  quantity: number;
  qty_silver: number;
  qty_gold: number;
  qty_prismatic: number;
}

export interface FarmPondFishRow {
  id: string;
  farm_id: string;
  fish_species: string;
  stocked_at: Date;
  current_weight_kg: string | number;
  fed_at: Date | null;
  growth_stage: string;
}

export interface FarmOrchardRow {
  id: string;
  farm_id: string;
  kind: 'orchard_tree' | 'beehive';
  slot_index: number;
  species_id: string;
  planted_at: Date;
  last_harvest_at: Date | null;
  watered_at: Date | null;
  tier: number;
}

export interface FarmArtisanJobRow {
  id: string;
  farm_id: string;
  station_id: string;
  slot_index: number;
  recipe_id: string;
  input_quality: CropQuality;
  quantity: number;
  started_at: Date;
  ready_at: Date;
  output_item_id: string;
  output_quantity: number;
  consumed_inputs?: Array<{ itemId: string; breakdown: Record<CropQuality, number> }> | null;
  output_quality: CropQuality;
  status: 'processing' | 'collected' | 'cancelled';
}

export interface FarmOrderRow {
  id: string;
  farm_id: string;
  day_key: string;
  slot: number;
  template_id: string;
  tier: 1 | 2 | 3;
  title: string;
  client_name: string;
  description: string;
  requirements: FarmOrderItemReq[];
  reward_coin: number;
  reward_fame: number;
  reward_xp: number;
  reward_reputation: number;
  status: 'open' | 'completed';
  completed_at: Date | null;
}

export interface FarmTractorRow {
  farm_id: string;
  tier: number;
  fuel: number;
  max_fuel: number;
  last_sweep_at: Date | null;
  total_sweeps: number;
  created_at: Date;
  updated_at: Date;
}

export interface FarmHelperRow {
  id: string;
  farm_id: string;
  helper_id: string;
  tier: number;
  assigned_scope: string;
  replant_seed_id: string | null;
  is_active: boolean;
  energy: number;
  max_energy: number;
  hired_at: Date;
  contract_expires_at: Date;
  last_run_at: Date;
  tasks_completed: number;
  created_at: Date;
  updated_at: Date;
}

export interface FarmHelperLogRow {
  id: string;
  farm_id: string;
  helper_id: string;
  action_type: string;
  target_label: string;
  item_id: string | null;
  quantity: number;
  quality: string | null;
  xp_earned: number;
  created_at: Date;
}

export interface FarmMarketTradeRow {
  id: string;
  farm_id: string;
  slot_key: string;
  boat_id: string;
  trade_type: 'sell_surge' | 'buy_supply' | 'ship_order';
  item_id: string;
  quality: string | null;
  quantity: number;
  unit_price: number;
  surge_pct: number;
  total_coin: number;
  fame_earned: number;
  created_at: Date;
}

const VALID_SUB_ZONES = new Set<FarmSubZoneId>(Object.keys(FARM_ZONE_UNLOCKS) as FarmSubZoneId[]);

export function parseTools(raw: Record<string, unknown> | null | undefined): FarmToolLevels {
  const clamp = (v: unknown): 1 | 2 | 3 | 4 => {
    const n = Number(v);
    if (n === 2 || n === 3 || n === 4) return n;
    return 1;
  };
  return {
    hoe: clamp(raw?.hoe),
    watering_can: clamp(raw?.watering_can),
    scythe: clamp(raw?.scythe),
  };
}

export function siloLevelForCapacity(capacity: number): number {
  let level = 0;
  for (const tier of WAREHOUSE_UPGRADE_TIERS) {
    if (capacity >= tier.capacity) level = tier.tier;
  }
  return level;
}

export function parseFacilities(
  raw: Record<string, unknown> | null | undefined,
  warehouseCapacity: number,
): FarmFacilityLevels {
  const clamp = <T extends number>(v: unknown, min: number, max: number, fallback: T): T => {
    const n = Number(v);
    if (!Number.isInteger(n)) return fallback;
    return Math.max(min, Math.min(max, n)) as T;
  };
  return {
    silo: siloLevelForCapacity(warehouseCapacity),
    coop: clamp<1 | 2 | 3>(raw?.coop, 1, 3, 1),
    barn: clamp<1 | 2 | 3>(raw?.barn, 1, 3, 1),
    greenhouse: clamp<0 | 1 | 2>(raw?.greenhouse, 0, 2, 0),
    artisan_mill: clamp<1 | 2 | 3 | 4>(raw?.artisan_mill, 1, 4, 1),
    aerator: clamp<0 | 1 | 2>(raw?.aerator, 0, 2, 0),
  };
}

export function parseUnlockedZones(raw: string[] | null | undefined): FarmSubZoneId[] {
  const set = new Set<FarmSubZoneId>(['homestead', 'field_starter']);
  if (Array.isArray(raw)) {
    for (const z of raw) {
      if (VALID_SUB_ZONES.has(z as FarmSubZoneId)) set.add(z as FarmSubZoneId);
    }
  }
  return Array.from(set);
}

/** Stable numeric fingerprint of access_version UUID for FarmSummaryState DTO. */
export function accessVersionToNumber(version: string | null | undefined): number {
  if (!version) return 1;
  let hash = 0;
  for (let i = 0; i < version.length; i++) {
    hash = (Math.imul(hash, 31) + version.charCodeAt(i)) >>> 0;
  }
  return hash || 1;
}

export async function farmMutation<T>(
  ctx: AppContext,
  ownerId: string,
  action: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTx(ctx.db, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['farm:' + ownerId]);
    return action(tx);
  });
}

/**
 * Serializes a farm mutation under both the user's idempotency record and the farm advisory lock.
 * When `idempotencyKey` is provided, identical replays return the stored result atomically.
 */
export async function farmIdempotentMutation<T>(
  ctx: AppContext,
  userId: string,
  ownerId: string,
  idempotencyKey: string | undefined,
  actionPrefix: string,
  fingerprintObj: unknown,
  action: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTx(ctx.db, async (tx) => {
    // Acquire deterministic lock order when a guest acts on another player's farm with an idempotency key.
    const lockKeys =
      idempotencyKey && userId !== ownerId
        ? [`farm:${ownerId}`, `user:${userId}`].sort()
        : [`farm:${ownerId}`];
    for (const lk of lockKeys) {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lk]);
    }
    const actionKey = idempotencyKey ? `${actionPrefix}:${idempotencyKey}` : null;
    const fingerprint = JSON.stringify(fingerprintObj);
    if (actionKey) {
      const prior = await tx.query<{ fingerprint: string; result: T }>(
        'SELECT fingerprint, result FROM gameplay_actions WHERE user_id = $1 AND action_key = $2',
        [userId, actionKey],
      );
      if (prior.rows[0]) {
        if (prior.rows[0].fingerprint !== fingerprint) {
          throw conflict('idempotency_conflict', 'Yêu cầu đã được dùng cho thao tác khác.');
        }
        return prior.rows[0].result;
      }
    }
    const result = await action(tx);
    if (actionKey) {
      await tx.query(
        'INSERT INTO gameplay_actions(user_id, action_key, fingerprint, result) VALUES($1, $2, $3, $4)',
        [userId, actionKey, fingerprint, JSON.stringify(result)],
      );
    }
    return result;
  });
}

export async function publishFarmDelta(ctx: AppContext, delta: FarmStateDelta): Promise<void> {
  try {
    await ctx.redis.publish('farm:updated', JSON.stringify(delta));
  } catch {
    // Non-fatal: committed database state remains authoritative on next fetch.
  }
}

export async function resolveFarmWeatherBuff(ctx: AppContext): Promise<FarmWeatherBuff> {
  try {
    const telemetry = await worldWeather(ctx);
    return getWeatherFarmBuff(telemetry.condition);
  } catch {
    return getWeatherFarmBuff('clear');
  }
}

export async function ensureFarmPlots(q: Queryable, farmId: string): Promise<void> {
  const countRes = await q.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM farm_plots WHERE farm_id = $1',
    [farmId],
  );
  if ((countRes.rows[0]?.n ?? 0) >= FARM_PLOT_CONFIGS.length) return;

  const indices: number[] = [];
  const zones: string[] = [];
  const unlocked: boolean[] = [];
  const prices: number[] = [];
  for (const cfg of FARM_PLOT_CONFIGS) {
    indices.push(cfg.index);
    zones.push(cfg.zoneId);
    unlocked.push(cfg.isStarterUnlocked);
    prices.push(cfg.unlockPrice);
  }

  await q.query(
    `INSERT INTO farm_plots (farm_id, plot_index, zone_id, is_unlocked, unlock_price, growth_stage, is_tilled)
     SELECT $1, u.idx, u.zone_id, u.is_unlocked, u.unlock_price, 'empty', false
     FROM unnest($2::smallint[], $3::text[], $4::boolean[], $5::integer[])
       AS u(idx, zone_id, is_unlocked, unlock_price)
     ON CONFLICT (farm_id, plot_index) DO NOTHING`,
    [farmId, indices, zones, unlocked, prices],
  );
}

export async function ensureFarmTractor(q: Queryable, farmId: string): Promise<FarmTractorRow> {
  const existing = await q.query<FarmTractorRow>('SELECT * FROM farm_tractor WHERE farm_id = $1', [farmId]);
  if (existing.rows[0]) return existing.rows[0];
  await q.query(
    `INSERT INTO farm_tractor (farm_id, tier, fuel, max_fuel)
     VALUES ($1, 0, 0, 100)
     ON CONFLICT (farm_id) DO NOTHING`,
    [farmId],
  );
  const loaded = await q.query<FarmTractorRow>('SELECT * FROM farm_tractor WHERE farm_id = $1', [farmId]);
  return loaded.rows[0]!;
}

export function formatTractorState(row: FarmTractorRow | null | undefined): FarmTractorState {
  const rawTier = Number(row?.tier ?? 0);
  const tier: TractorTier = rawTier === 1 || rawTier === 2 || rawTier === 3 ? rawTier : 0;
  const activeDef = tier > 0 ? TRACTOR_TIERS[tier as ActiveTractorTier] : null;
  const maxFuel = activeDef ? activeDef.maxFuel : Math.max(100, Number(row?.max_fuel ?? 100));
  const fuel = Math.max(0, Math.min(maxFuel, Number(row?.fuel ?? 0)));
  return {
    tier,
    fuel,
    maxFuel,
    lastSweepAt: row?.last_sweep_at ? row.last_sweep_at.toISOString() : null,
    totalSweeps: Math.max(0, Number(row?.total_sweeps ?? 0)),
    cooldownMs: activeDef ? activeDef.sweepCooldownMs : 0,
    driveSpeedPx: activeDef ? activeDef.driveSpeedPx : 0,
    maxSweepPlots: activeDef ? activeDef.maxSweepPlots : 0,
  };
}

export function formatHelperState(row: FarmHelperRow, nowMs: number): FarmHelperState {
  const rawTier = Number(row.tier);
  const tier: FarmHelperTier = rawTier === 2 || rawTier === 3 ? rawTier : 1;
  const scope: FarmHelperScope =
    row.assigned_scope === 'farm' || row.assigned_scope === 'valley' ? row.assigned_scope : 'all';
  const contractExpiresAtMs = row.contract_expires_at.getTime();
  return {
    helperId: row.helper_id as FarmHelperId,
    tier,
    assignedScope: scope,
    replantSeedId: row.replant_seed_id ?? null,
    isActive: Boolean(row.is_active),
    energy: Math.max(0, row.energy),
    maxEnergy: Math.max(50, row.max_energy),
    hiredAt: row.hired_at.toISOString(),
    contractExpiresAt: row.contract_expires_at.toISOString(),
    lastRunAt: row.last_run_at.toISOString(),
    tasksCompleted: Math.max(0, row.tasks_completed),
    isExpired: nowMs >= contractExpiresAtMs,
  };
}

export function formatHelperLog(row: FarmHelperLogRow): FarmHelperLogEntry {
  const q =
    row.quality === 'normal' ||
    row.quality === 'silver' ||
    row.quality === 'gold' ||
    row.quality === 'prismatic'
      ? row.quality
      : null;
  return {
    id: row.id,
    helperId: row.helper_id as FarmHelperId,
    actionType: row.action_type as FarmHelperLogActionType,
    targetLabel: row.target_label,
    itemId: row.item_id ?? null,
    quantity: Math.max(0, row.quantity),
    quality: q,
    xpEarned: Math.max(0, row.xp_earned),
    createdAt: row.created_at.toISOString(),
  };
}

export async function getFarmScarecrowQualityBonusPct(
  q: Queryable,
  farmId: string,
  nowMs: number,
): Promise<number> {
  const res = await q.query<FarmHelperRow>(
    `SELECT * FROM farm_helpers WHERE farm_id = $1 AND helper_id = 'ai_scarecrow'`,
    [farmId],
  );
  const row = res.rows[0];
  if (!row) return 0;
  return getActiveScarecrowQualityBonusPct([formatHelperState(row, nowMs)], nowMs);
}

export async function getOrCreateFarm(q: Queryable, userId: string): Promise<FarmRecord> {
  const existing = await q.query<FarmRecord>('SELECT * FROM farms WHERE user_id = $1', [userId]);
  if (existing.rows[0]) {
    await ensureFarmPlots(q, existing.rows[0].id);
    await ensureFarmTractor(q, existing.rows[0].id);
    return existing.rows[0];
  }

  const inserted = await q.query<FarmRecord>(
    `INSERT INTO farms (user_id, is_public, warehouse_capacity)
     VALUES ($1, true, 100)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING *`,
    [userId],
  );
  if (!inserted.rows[0]) {
    const concurrent = await q.query<FarmRecord>('SELECT * FROM farms WHERE user_id = $1', [userId]);
    const row = concurrent.rows[0]!;
    await ensureFarmPlots(q, row.id);
    await ensureFarmTractor(q, row.id);
    return row;
  }
  const farm = inserted.rows[0];

  await ensureFarmPlots(q, farm.id);
  await ensureFarmTractor(q, farm.id);

  // Authentic Stardew-style starter farm: 2 starter Chickens + starter seeds & grain feed (never a coin-zero dead-end!).
  await q.query(
    `INSERT INTO farm_animals (farm_id, animal_type, name, zone_id, happiness)
     VALUES
       ($1, 'chicken', 'Gà Mái Tơ', 'barn_poultry', 60),
       ($1, 'chicken', 'Gà Ri Vàng', 'barn_poultry', 60)
     ON CONFLICT DO NOTHING`,
    [farm.id],
  );

  for (const s of FARM_STARTER_KIT.seeds) {
    await putFarmItem(q, farm.id, s.itemId, s.quantity, 'seed', 'normal');
  }
  for (const f of FARM_STARTER_KIT.feeds) {
    await putFarmItem(q, farm.id, f.itemId, f.quantity, 'supply', 'normal');
  }

  return farm;
}

export interface LiveFarmPosition {
  mapKind: FarmMapKind;
  x: number;
  y: number;
  isDrivingTractor: boolean;
  updatedAt: number;
}

/**
 * Verifies real-time spatial proximity (and optional tractor mount state) against the live
 * position synced by BaseFarmRoom into Redis. When no active room position is present (e.g.,
 * headless API integration tests), passes gracefully so REST contract tests stay intact.
 */
export async function verifyFarmProximity(
  ctx: AppContext,
  userId: string,
  ownerId: string,
  target: { mapKind: FarmMapKind; x: number; y: number },
  opts: { maxDistPx?: number; requireDrivingTractor?: boolean } = {},
): Promise<void> {
  const raw = await ctx.redis.get(`farm:pos:${ownerId}:${userId}`);
  if (!raw) return;
  let pos: LiveFarmPosition;
  try {
    pos = JSON.parse(raw) as LiveFarmPosition;
  } catch {
    return;
  }
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
  // Ignore stale snapshots older than 12s
  if (Date.now() - Number(pos.updatedAt ?? 0) > 12_000) return;

  if (pos.mapKind !== target.mapKind) {
    throw badRequest('wrong_farm_map', 'Bạn cần sang đúng khu vực bản đồ Nông Trại để thao tác.');
  }
  if (opts.requireDrivingTractor && !pos.isDrivingTractor) {
    throw badRequest('tractor_not_mounted', 'Bạn cần lên lái Máy Cày [T] trước khi quét luống!');
  }
  const maxDist = opts.maxDistPx ?? 240;
  const dist = Math.hypot(pos.x - target.x, pos.y - target.y);
  if (dist > maxDist) {
    throw badRequest('too_far', 'Hãy di chuyển lại gần mục tiêu hơn để thao tác!');
  }
}

export async function requireFarmAccess(ctx: AppContext, visitorId: string, ownerId: string): Promise<void> {
  if (visitorId === ownerId) return;
  const farm = await ctx.db.query<FarmRecord>('SELECT * FROM farms WHERE user_id = $1', [ownerId]);
  if (!farm.rows[0]) throw notFound('Trang trại chưa mở.');
  if (
    !farm.rows[0].is_public &&
    (await ctx.redis.get(`farm:grant:${ownerId}:${visitorId}`)) !== farm.rows[0].access_version
  ) {
    throw forbidden('Cần mật khẩu của chủ trang trại.');
  }
}

export async function recordDiscoveredItem(tx: Queryable, farmId: string, itemId: string): Promise<void> {
  await tx.query(
    `UPDATE farms
        SET discovered_items = CASE
          WHEN $2 = ANY(discovered_items) THEN discovered_items
          ELSE array_append(discovered_items, $2)
        END,
        updated_at = now()
      WHERE id = $1`,
    [farmId, itemId],
  );
}

export async function grantFarmXp(
  tx: Queryable,
  farmId: string,
  xpDelta: number,
  reputationDelta = 0,
): Promise<{ level: number; previousLevel: number; xp: number; leveledUp: boolean; reputation: number }> {
  const safeXp = Math.max(0, Math.floor(xpDelta));
  const safeRep = Math.max(0, Math.floor(reputationDelta));
  const cur = await tx.query<{ farm_level: number; farm_xp: number; farm_reputation: number }>(
    'SELECT farm_level, farm_xp, farm_reputation FROM farms WHERE id = $1 FOR UPDATE',
    [farmId],
  );
  const row = cur.rows[0];
  if (!row) return { level: 1, previousLevel: 1, xp: 0, leveledUp: false, reputation: 0 };

  const nextXp = row.farm_xp + safeXp;
  const nextRep = row.farm_reputation + safeRep;
  const progress = getFarmLevelProgress(nextXp);
  const nextLevel = Math.max(row.farm_level, Math.min(MAX_FARM_LEVEL, progress.level));

  if (safeXp > 0 || safeRep > 0 || nextLevel !== row.farm_level) {
    await tx.query(
      'UPDATE farms SET farm_xp = $2, farm_level = $3, farm_reputation = $4, updated_at = now() WHERE id = $1',
      [farmId, nextXp, nextLevel, nextRep],
    );
  }
  return {
    level: nextLevel,
    previousLevel: row.farm_level,
    xp: nextXp,
    leveledUp: nextLevel > row.farm_level,
    reputation: nextRep,
  };
}

export async function getRemainingCoopFame(q: Queryable, userId: string, now: Date): Promise<number> {
  const { dayKey } = vietnamDayString(now);
  const res = await q.query<{ fame_earned: number }>(
    'SELECT fame_earned FROM farm_coop_fame_daily WHERE user_id = $1 AND day_key = $2::date',
    [userId, dayKey],
  );
  const earned = res.rows[0]?.fame_earned ?? 0;
  return Math.max(0, FARM_COOP_FAME_DAILY_CAP - earned);
}

/** Atomically awards co-op guest Fame capped strictly at 150 Fame / Vietnam UTC+7 day. */
export async function awardCoopFame(
  tx: Tx,
  ctx: AppContext,
  visitorId: string,
  desiredFame: number,
  reason: string,
  idempotencyKey: string,
): Promise<{ fameAwarded: number; remaining: number }> {
  const { dayKey } = vietnamDayString(ctx.now());
  await tx.query(
    `INSERT INTO farm_coop_fame_daily (user_id, day_key, fame_earned)
     VALUES ($1, $2::date, 0)
     ON CONFLICT (user_id, day_key) DO NOTHING`,
    [visitorId, dayKey],
  );
  const locked = await tx.query<{ fame_earned: number }>(
    'SELECT fame_earned FROM farm_coop_fame_daily WHERE user_id = $1 AND day_key = $2::date FOR UPDATE',
    [visitorId, dayKey],
  );
  const earned = locked.rows[0]?.fame_earned ?? 0;
  const available = Math.max(0, FARM_COOP_FAME_DAILY_CAP - earned);
  const award = Math.min(desiredFame, available);

  if (award <= 0) {
    return { fameAwarded: 0, remaining: 0 };
  }

  // Idempotent guard: check whether this exact help key was already credited
  const dup = await tx.query<{ id: number }>('SELECT id FROM ledger_entries WHERE idempotency_key = $1', [
    idempotencyKey,
  ]);
  if (dup.rowCount) {
    return { fameAwarded: 0, remaining: available };
  }

  await tx.query(
    'UPDATE farm_coop_fame_daily SET fame_earned = fame_earned + $3, updated_at = now() WHERE user_id = $1 AND day_key = $2::date',
    [visitorId, dayKey, award],
  );
  await postLedger(tx, {
    userId: visitorId,
    currency: 'fame',
    amount: award,
    reason,
    idempotencyKey,
    metadata: { dayKey },
  });

  return { fameAwarded: award, remaining: Math.max(0, available - award) };
}

export function normalizeQualityCounts(row: FarmWarehouseItemRow): Record<CropQuality, number> {
  const silver = Math.max(0, row.qty_silver ?? 0);
  const gold = Math.max(0, row.qty_gold ?? 0);
  const prismatic = Math.max(0, row.qty_prismatic ?? 0);
  const normal = Math.max(0, row.quantity - silver - gold - prismatic);
  return { normal, silver, gold, prismatic };
}

/**
 * Adds items into the farm silo warehouse, tracking quality buckets on the single (farm_id, item_id) row.
 * Backward-compatible with `resident.ts` signature: `putFarmItem(tx, farmId, itemId, quantity, category?)`.
 */
export async function putFarmItem(
  tx: Queryable,
  farmId: string,
  itemId: string,
  quantity: number,
  category?: FarmDbCategory | string,
  quality: CropQuality = 'normal',
): Promise<void> {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw badRequest('invalid_quantity', 'Số lượng phải là số nguyên dương.');
  }
  const farm = await tx.query<{ warehouse_capacity: number }>(
    'SELECT warehouse_capacity FROM farms WHERE id = $1 FOR UPDATE',
    [farmId],
  );
  const total = await tx.query<{ n: number }>(
    'SELECT COALESCE(sum(quantity), 0)::int AS n FROM farm_warehouse_items WHERE farm_id = $1',
    [farmId],
  );
  if (total.rows[0]!.n + quantity > farm.rows[0]!.warehouse_capacity) {
    throw badRequest('warehouse_full', 'Kho nông trại đã đầy sức chứa. Hãy nâng cấp kho.');
  }

  const resolvedCat: FarmDbCategory =
    (category as FarmDbCategory | undefined) ?? getFarmItemMeta(itemId)?.dbCategory ?? 'animal_product';
  const addSilver = quality === 'silver' ? quantity : 0;
  const addGold = quality === 'gold' ? quantity : 0;
  const addPrismatic = quality === 'prismatic' ? quantity : 0;

  await tx.query(
    `INSERT INTO farm_warehouse_items (farm_id, item_id, category, quantity, qty_silver, qty_gold, qty_prismatic)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (farm_id, item_id) DO UPDATE
       SET quantity = farm_warehouse_items.quantity + EXCLUDED.quantity,
           qty_silver = farm_warehouse_items.qty_silver + EXCLUDED.qty_silver,
           qty_gold = farm_warehouse_items.qty_gold + EXCLUDED.qty_gold,
           qty_prismatic = farm_warehouse_items.qty_prismatic + EXCLUDED.qty_prismatic,
           updated_at = now()`,
    [farmId, itemId, resolvedCat, quantity, addSilver, addGold, addPrismatic],
  );
}

/**
 * Deducts items from the farm silo warehouse.
 * - When `quality` is provided, deducts strictly from that quality stack.
 * - When omitted (default, used by seeds/feeds/orders/Resident Kitchen), consumes lowest quality first
 *   (normal -> silver -> gold -> prismatic) so high-value mutations are preserved!
 */
export async function takeFarmItem(
  tx: Queryable,
  farmId: string,
  itemId: string,
  quantity: number,
  quality?: CropQuality,
): Promise<{ consumedQuality: CropQuality; breakdown: Record<CropQuality, number> }> {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw badRequest('invalid_quantity', 'Số lượng phải là số nguyên dương.');
  }

  const res = await tx.query<FarmWarehouseItemRow>(
    'SELECT * FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = $2 FOR UPDATE',
    [farmId, itemId],
  );
  const row = res.rows[0];
  if (!row || row.quantity < quantity) {
    throw badRequest('insufficient_inventory', 'Không đủ nguyên liệu trong kho.');
  }

  const counts = normalizeQualityCounts(row);
  let takenNormal = 0;
  let takeSilver = 0;
  let takeGold = 0;
  let takePrismatic = 0;
  let consumedQuality: CropQuality = 'normal';

  if (quality) {
    if (counts[quality] < quantity) {
      throw badRequest('insufficient_inventory', 'Không đủ nông sản đạt phẩm chất yêu cầu trong kho.');
    }
    if (quality === 'normal') takenNormal = quantity;
    else if (quality === 'silver') takeSilver = quantity;
    else if (quality === 'gold') takeGold = quantity;
    else if (quality === 'prismatic') takePrismatic = quantity;
    consumedQuality = quality;
  } else {
    let rem = quantity;
    const takeFrom = (avail: number) => {
      const taken = Math.min(avail, rem);
      rem -= taken;
      return taken;
    };
    takenNormal = takeFrom(counts.normal);
    takeSilver = takeFrom(counts.silver);
    takeGold = takeFrom(counts.gold);
    takePrismatic = takeFrom(counts.prismatic);
    if (rem > 0) {
      throw badRequest('insufficient_inventory', 'Không đủ nguyên liệu trong kho.');
    }
    // Report the LOWEST quality consumed across the batch so multi-quality stacks cannot be laundered upward.
    if (takenNormal > 0) consumedQuality = 'normal';
    else if (takeSilver > 0) consumedQuality = 'silver';
    else if (takeGold > 0) consumedQuality = 'gold';
    else consumedQuality = 'prismatic';
  }

  const nextTotal = row.quantity - quantity;
  if (nextTotal === 0) {
    await tx.query('DELETE FROM farm_warehouse_items WHERE id = $1', [row.id]);
  } else {
    await tx.query(
      `UPDATE farm_warehouse_items
          SET quantity = $2,
              qty_silver = qty_silver - $3,
              qty_gold = qty_gold - $4,
              qty_prismatic = qty_prismatic - $5,
              updated_at = now()
        WHERE id = $1`,
      [row.id, nextTotal, takeSilver, takeGold, takePrismatic],
    );
  }
  return {
    consumedQuality,
    breakdown: {
      normal: takenNormal,
      silver: takeSilver,
      gold: takeGold,
      prismatic: takePrismatic,
    },
  };
}

/** Returns all plot indices inside the same bed covered by a sprinkler anchored at `anchorIndex`. */
export function getSprinklerCoveredPlotIndices(anchorIndex: number, tier: SprinklerTier): number[] {
  const bed = getFarmPlotBed(anchorIndex);
  const local = anchorIndex - bed.startIndex;
  const col = local % bed.cols;
  const row = Math.floor(local / bed.cols);
  const covered: number[] = [];

  if (tier === 1) {
    for (const dc of [-1, 0, 1]) {
      const nc = col + dc;
      if (nc >= 0 && nc < bed.cols) {
        covered.push(bed.startIndex + row * bed.cols + nc);
      }
    }
  } else {
    for (const dr of [-1, 0, 1]) {
      for (const dc of [-1, 0, 1]) {
        const nc = col + dc;
        const nr = row + dr;
        if (nc >= 0 && nc < bed.cols && nr >= 0 && nr < bed.rows) {
          covered.push(bed.startIndex + nr * bed.cols + nc);
        }
      }
    }
  }
  return covered;
}

/** Computes effective sprinkler tier covering each plot index (0..59). */
export function computeEffectiveSprinklerMap(plots: readonly FarmPlotRow[]): Map<number, 0 | 1 | 2> {
  const map = new Map<number, 0 | 1 | 2>();
  for (const p of plots) {
    if (p.sprinkler_tier === 1 || p.sprinkler_tier === 2) {
      const covered = getSprinklerCoveredPlotIndices(p.plot_index, p.sprinkler_tier);
      for (const idx of covered) {
        const prev = map.get(idx) ?? 0;
        if (p.sprinkler_tier > prev) map.set(idx, p.sprinkler_tier);
      }
    }
  }
  return map;
}

export function getWateringCanMoistureSec(tools: FarmToolLevels): number {
  const def = FARM_TOOL_TIERS.watering_can.find((t) => t.tier === tools.watering_can);
  return def?.moistureDurationSec ?? 1800;
}

export interface ComputedPlotView {
  dto: FarmPlotState & { id: string; stage: CropGrowthStage };
  isMoist: boolean;
  effectiveSprinklerTier: 0 | 1 | 2;
  zoneSpeedBonusPct: number;
  zoneQualityBonusPct: number;
  facilitySpeedBonusPct: number;
  accumulatedBaseSec: number;
  preferredZoneBonus: boolean;
}

export function computePlotView(
  plot: FarmPlotRow,
  effectiveSprinklerTier: 0 | 1 | 2,
  tools: FarmToolLevels,
  facilities: FarmFacilityLevels,
  weatherBuff: FarmWeatherBuff,
  nowMs: number,
): ComputedPlotView {
  const zoneId = getPlotZoneId(plot.plot_index);
  const zoneDef = FARM_ZONE_UNLOCKS[zoneId];
  const moistureSec = getWateringCanMoistureSec(tools);
  const wateredMoist = isPlotMoist(plot.watered_at, nowMs, moistureSec);
  const autoRain = !zoneDef.weatherProof && weatherBuff.autoWatersOutdoor;
  const isMoist = zoneDef.autoMoisture || effectiveSprinklerTier > 0 || autoRain || wateredMoist;

  const fertType: FertilizerType | null =
    plot.fertilizer_type === 'bio' || plot.fertilizer_type === 'worm' || plot.fertilizer_type === 'golden'
      ? plot.fertilizer_type
      : plot.is_fertilized
        ? 'bio'
        : null;

  // Greenhouse Lv2 sets total greenhouse speed to 40% (exact advertised value, no double-stacking with 25% zone base).
  const facilitySpeedBonusPct = zoneId === 'greenhouse' && facilities.greenhouse >= 2 ? 40 : 0;
  const facilityQualityBonusPct = zoneId === 'greenhouse' && facilities.greenhouse >= 2 ? 5 : 0;

  const cropId = (plot.crop_id as CropId | null) ?? null;
  const cropDef = cropId ? CROPS[cropId] : undefined;
  const preferredZoneBonus = Boolean(cropDef?.preferredZone && cropDef.preferredZone === zoneId);

  const zoneSpeedBonusPct = zoneDef.speedBonusPct;
  const zoneQualityBonusPct =
    zoneDef.qualityBonusPct +
    facilityQualityBonusPct +
    (preferredZoneBonus ? FARM_PREFERRED_ZONE_QUALITY_BONUS_PCT : 0);
  const weatherSpeedMultiplier = zoneDef.weatherProof ? 1.0 : weatherBuff.growthSpeedMultiplier;

  let growthStage: CropGrowthStage = 'empty';
  let progressPct = 0;
  let readyAt: string | null = null;
  let accumulatedBaseSec = 0;

  if (cropId && plot.planted_at && cropDef) {
    const rawAcc =
      plot.growth_accumulated_sec !== undefined && plot.growth_accumulated_sec !== null
        ? Number(plot.growth_accumulated_sec)
        : undefined;
    const growthUpdatedAtMs = plot.growth_updated_at
      ? plot.growth_updated_at.getTime()
      : rawAcc !== undefined && rawAcc > 0
        ? plot.planted_at.getTime()
        : null;

    const growthOpts = {
      isFertilized: plot.is_fertilized,
      fertilizerType: fertType,
      isMoist,
      zoneSpeedBonusPct,
      weatherSpeedMultiplier,
      facilitySpeedBonusPct,
      preferredZoneMatch: preferredZoneBonus,
      accumulatedSec: growthUpdatedAtMs !== null ? rawAcc : undefined,
      growthUpdatedAtMs,
    };

    accumulatedBaseSec = getCropAccumulatedBaseSec(plot.planted_at, cropDef, growthOpts, nowMs);
    const progress = getCropGrowthProgress(plot.planted_at, cropDef, growthOpts, nowMs);
    growthStage = progress.stage;
    progressPct = progress.progressPct;
    readyAt = new Date(progress.readyAtMs).toISOString();
  }

  const state = getPlotState(
    {
      isUnlocked: plot.is_unlocked,
      isTilled: plot.is_tilled,
      wateredAt: plot.watered_at,
      cropId,
      plantedAt: plot.planted_at,
      isFertilized: plot.is_fertilized,
      fertilizerType: fertType,
      isMoistOverride: isMoist,
    },
    nowMs,
  );
  // Ensure composite state reflects accelerated maturity when zone/weather speed finished the crop.
  const effectiveState = cropId && growthStage === 'mature' ? 'mature' : state;

  return {
    dto: {
      id: plot.id,
      plotIndex: plot.plot_index,
      zoneId,
      isUnlocked: plot.is_unlocked,
      unlockPrice: getPlotUnlockPrice(plot.plot_index),
      isTilled: plot.is_tilled,
      wateredAt: plot.watered_at ? plot.watered_at.toISOString() : null,
      isMoist,
      cropId,
      plantedAt: plot.planted_at ? plot.planted_at.toISOString() : null,
      isFertilized: plot.is_fertilized || fertType !== null,
      fertilizerType: fertType,
      sprinklerTier: (plot.sprinkler_tier === 1 || plot.sprinkler_tier === 2 ? plot.sprinkler_tier : 0) as
        0 | 1 | 2,
      growthStage,
      stage: growthStage,
      state: effectiveState,
      progressPct,
      readyAt,
      cropQuality: (plot.crop_quality as CropQuality | null) ?? null,
      growthAccumulatedSec: Math.round(accumulatedBaseSec * 10) / 10,
      preferredZoneBonus,
    },
    isMoist,
    effectiveSprinklerTier,
    zoneSpeedBonusPct,
    zoneQualityBonusPct,
    facilitySpeedBonusPct,
    accumulatedBaseSec,
    preferredZoneBonus,
  };
}

/** Gentle hunger happiness decay (cozy floor = 30) so feeding & petting stay meaningful over time. */
export function computeEffectiveAnimalHappiness(
  animal: FarmAnimalRow,
  nowMs: number,
  isHungry: boolean,
): number {
  const base = Math.max(0, Math.min(100, animal.happiness));
  if (!isHungry) return base;
  const def = Object.values(ANIMALS).find((a) => a.type === animal.animal_type);
  const decaySec = def?.hungerDecaySec ?? 900;
  const lastCareMs = Math.max(
    animal.fed_at?.getTime() ?? 0,
    animal.petted_at?.getTime() ?? 0,
    animal.last_yield_at?.getTime() ?? 0,
    animal.created_at?.getTime() ?? nowMs,
  );
  const unfedSec = Math.max(0, (nowMs - lastCareMs) / 1000);
  if (unfedSec <= decaySec * 2) return base;
  const decaySteps = Math.floor((unfedSec - decaySec * 2) / decaySec);
  return Math.max(30, base - decaySteps * 5);
}

export function getEffectiveWateringCanCharges(farm: FarmRecord, tools: FarmToolLevels): number {
  const maxCharges = getWateringCanMaxCharges(tools.watering_can);
  if (typeof farm.watering_can_charges !== 'number' || !Number.isFinite(farm.watering_can_charges)) {
    return maxCharges;
  }
  return Math.max(0, Math.min(maxCharges, Math.floor(farm.watering_can_charges)));
}

export function computePondFishView(fish: FarmPondFishRow, aeratorLevel: number, nowMs: number) {
  const def = POND_FISHES[fish.fish_species as PondFishSpecies];
  if (!def) {
    return {
      weightKg: Number(fish.current_weight_kg) || 0.1,
      stage: 'fingerling' as const,
      progressPct: 0,
      readyToHarvest: false,
      estimatedValueCoin: 20,
    };
  }
  const weightKg = fish.fed_at
    ? calculatePondFishWeight(fish.fed_at, def, aeratorLevel, nowMs)
    : Math.max(0.1, Number(fish.current_weight_kg) || 0.1);
  const stage = getPondFishStage(weightKg, def);
  const speedBonus = aeratorLevel >= 2 ? 1.3 : aeratorLevel >= 1 ? 1.15 : 1.0;
  const elapsedSec = fish.fed_at ? Math.max(0, (nowMs - fish.fed_at.getTime()) / 1000) : 0;
  const effectiveSec = elapsedSec * speedBonus;
  const progressPct = Math.min(100, Math.floor((effectiveSec / def.growthDurationSec) * 100));
  const readyToHarvest = Boolean(fish.fed_at && effectiveSec >= def.growthDurationSec);
  const aeratorValueMult = aeratorLevel >= 2 && stage === 'specialty' ? 1.15 : 1.0;
  const estimatedValueCoin = Math.round(weightKg * def.pricePerKg * aeratorValueMult);

  return { weightKg, stage, progressPct, readyToHarvest, estimatedValueCoin };
}

export function getAnimalFeedIntervalMs(animalType: string, facilities: FarmFacilityLevels): number {
  const def = Object.values(ANIMALS).find((a) => a.type === animalType);
  if (!def) return 600_000;
  const housingLevel = def.housingKind === 'coop' ? facilities.coop : facilities.barn;
  const tier = FARM_FACILITY_TIERS[def.housingKind].find((t) => t.level === housingLevel);
  const speedPct = tier?.speedBonusPct ?? 0;
  return Math.round((def.feedIntervalSec * 1000) / (1 + speedPct / 100));
}

export async function ensureDailyOrders(
  q: Queryable,
  farmId: string,
  farmLevel: number,
  dayKey: string,
): Promise<FarmOrderRow[]> {
  const existing = await q.query<FarmOrderRow>(
    'SELECT * FROM farm_orders WHERE farm_id = $1 AND day_key = $2::date ORDER BY slot ASC',
    [farmId, dayKey],
  );
  if (existing.rows.length > 0) return existing.rows;

  const templates = generateDailyFarmOrders(farmId, dayKey, farmLevel, 3);
  for (let slot = 0; slot < templates.length; slot++) {
    const t = templates[slot]!;
    await q.query(
      `INSERT INTO farm_orders (
         farm_id, day_key, slot, template_id, tier, title, client_name, description,
         requirements, reward_coin, reward_fame, reward_xp, reward_reputation, status
       )
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, 'open')
       ON CONFLICT (farm_id, day_key, slot) DO NOTHING`,
      [
        farmId,
        dayKey,
        slot,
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

  const loaded = await q.query<FarmOrderRow>(
    'SELECT * FROM farm_orders WHERE farm_id = $1 AND day_key = $2::date ORDER BY slot ASC',
    [farmId, dayKey],
  );
  return loaded.rows;
}

export function buildWarehouseItemsView(rows: readonly FarmWarehouseItemRow[]) {
  const items: Array<{
    id: string;
    itemId: string;
    category: string;
    tab: string;
    quality: CropQuality;
    quantity: number;
  }> = [];
  let used = 0;

  for (const w of rows) {
    used += w.quantity;
    const counts = normalizeQualityCounts(w);
    const tab = getWarehouseTabForItem(w.item_id);
    for (const quality of ['normal', 'silver', 'gold', 'prismatic'] as const) {
      const qty = counts[quality];
      if (qty > 0) {
        items.push({
          id: quality === 'normal' ? w.id : `${w.id}:${quality}`,
          itemId: w.item_id,
          category: w.category,
          tab,
          quality,
          quantity: qty,
        });
      }
    }
  }
  return { items, used };
}

/** Counts currently blooming or mature synergy plots (Sunflower / Golden Lotus) for Apiary Royal Honey. */
export function countApiarySynergyPlots(computedPlots: readonly ComputedPlotView[]): number {
  let count = 0;
  for (const p of computedPlots) {
    const cropId = p.dto.cropId;
    if (!cropId) continue;
    const def = CROPS[cropId];
    if (def?.apiarySynergy && (p.dto.growthStage === 'blooming' || p.dto.growthStage === 'mature')) {
      count++;
    }
  }
  return count;
}

/** Maps a warehouse/shop itemId back to crop harvest id if legacy short crop id was supplied. */
export function normalizeProduceItemId(itemId: string): string {
  return Object.values(CROPS).find((c) => c.id === itemId)?.harvestItemId ?? itemId;
}

export function isSellableProduce(itemId: string): boolean {
  const meta = getFarmItemMeta(itemId);
  if (meta) {
    return (
      meta.dbCategory === 'crop' ||
      meta.dbCategory === 'animal_product' ||
      meta.dbCategory === 'artisan' ||
      meta.dbCategory === 'orchard'
    );
  }
  return (
    Object.values(CROPS).some((c) => c.harvestItemId === itemId || c.id === itemId) ||
    Object.values(ANIMALS).some((a) => a.yieldItemId === itemId) ||
    Object.values(POND_FISHES).some((f) => f.harvestItemId === itemId) ||
    Object.values(ORCHARD_TREES).some((t) => t.harvestItemId === itemId) ||
    itemId === BEEHIVE_CONFIG.baseYieldItemId ||
    itemId === BEEHIVE_CONFIG.royalYieldItemId
  );
}

/** True for buyable seeds/supplies/stocks eligible for 50% Silo buyback (eliminates permanent Silo clutter). */
export function isSellableSupplyBuyback(itemId: string): boolean {
  if (isSellableProduce(itemId)) return false;
  return (
    isFarmShopBuyableItem(itemId) ||
    itemId === 'tool_hoe' ||
    itemId === 'tool_watering_can' ||
    itemId.startsWith('seed_') ||
    itemId.startsWith('stock_') ||
    itemId.startsWith('sapling_') ||
    itemId.startsWith('feed_') ||
    itemId.startsWith('fertilizer_') ||
    itemId.startsWith('sprinkler_')
  );
}
