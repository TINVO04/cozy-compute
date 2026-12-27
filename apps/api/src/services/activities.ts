import { randomBytes } from 'node:crypto';
import {
  applyMultiplier,
  deliveryTimeLimitMs,
  rollFish,
  softCapMultiplier,
  startOfUtcDay,
  timedReward,
} from '@cozy/economy';
import {
  CAFE_CUSTOMERS,
  CAFE_INGREDIENTS,
  DELIVERY_DESTINATIONS,
  DELIVERY_PACKAGES,
  BOATS,
  FISH,
  FISHING_RODS,
  PLAYER_SPEED,
  TILE,
  ZONES,
  zoneCenter,
  calculateFishSize,
  computePowerCastTarget,
  createTensionFightPlan,
  getFishArchetype,
  getFishShadowTier,
  oceanZoneAt,
  rollFishingSequence,
  simulateTensionFight,
  fishingGround,
  POND_STRONG_CHANCE,
  pondStrongFish,
  fishingConditions,
  fishForConditions,
  DEFAULT_FISHING_BEHAVIOR_CONFIG,
  FISH_ARCHETYPE_REGISTRY,
  COMGA_ORDERS,
  COMGA_SAUCES,
  COMPANY_INCIDENTS,
  CYBER_DRILLS,
  DNTU_QUESTION_BANK,
  INTERIOR_ACTIVITY_DEFAULT_CONFIGS,
  toClientDntuQuestion,
  type ActivityConfigMap,
  type ComgaRoundSpec,
  type ComgaSauceId,
  type CyberTargetSpec,
  type FishArchetype,
  type FishingBehaviorConfig,
  type FishShadowTier,
  type InteriorActivityConfig,
  type InteriorActivitySlug,
  type InteriorVenueRoom,
  type RodConfig,
  type ShadowTierOverride,
  type TensionFightPlan,
  type TensionTelemetryPayload,
  type ZoneId,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable, type Tx } from '../db.js';
import { AppError, badRequest, conflict, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import { metrics } from '../metrics.js';
import { worldWeather } from './weather.js';
import { checkTimingPatterns, raiseFlag } from './abuse.js';
import { completeOnboardingStep, resolvedAppearance } from './players.js';
import { claimMythicFishCatch, lockMythicFishForHook, releaseMythicFishOnFail } from './mythic-fish.js';
import { recordSecurityEvent } from './security.js';
import { timingSafeStringEqual } from './text-sanitize.js';

export type JobSlug =
  'fishing' | 'delivery' | 'cafe' | 'comga_fryer' | 'cyber_esports' | 'company_bugfix' | 'dntu_scholar';

interface RunRow {
  id: string;
  user_id: string;
  activity_slug: JobSlug;
  nonce: string;
  state: Record<string, unknown>;
  status: string;
  started_at: Date;
  expires_at: Date;
}

export async function activityConfig<K extends keyof ActivityConfigMap>(
  q: Queryable,
  slug: K,
): Promise<ActivityConfigMap[K]> {
  const r = await q.query<{ config: ActivityConfigMap[K]; enabled: boolean }>(
    'SELECT config, enabled FROM activities WHERE slug = $1',
    [slug],
  );
  const row = r.rows[0];
  if (!row) throw notFound('Unknown activity.');
  if (!row.enabled)
    throw new AppError(409, 'activity_disabled', 'This activity is closed for maintenance. Try another one!');
  return row.config;
}

/** Validates the authoritative position the realtime server last published for this player. */
async function requireAt(ctx: AppContext, userId: string, zone: ZoneId): Promise<void> {
  const pos = await ctx.positionOf(userId);
  const z = ZONES.find((x) => x.id === zone)!;
  const pad = TILE;
  const fresh = pos && ctx.now().getTime() - pos.at < 15_000 && pos.room === 'town';
  const inside =
    pos &&
    pos.x >= z.rect.x - pad &&
    pos.x < z.rect.x + z.rect.w + pad &&
    pos.y >= z.rect.y - pad &&
    pos.y < z.rect.y + z.rect.h + pad;
  if (!fresh || !inside) {
    throw new AppError(409, 'not_at_location', `Walk over to ${z.label} first.`, { zone });
  }
}

async function rewardedToday(q: Queryable, userId: string, slug: string, now: Date): Promise<number> {
  const r = await q.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM activity_runs WHERE user_id = $1 AND activity_slug = $2 AND status = 'completed' AND completed_at >= $3`,
    [userId, slug, startOfUtcDay(now)],
  );
  return r.rows[0]?.n ?? 0;
}

async function startRun(
  ctx: AppContext,
  userId: string,
  slug: JobSlug,
  ttlMs: number,
  state: Record<string, unknown>,
) {
  return withTx(ctx.db, async (tx) => {
    // One active run per activity. Starting again abandons the old run.
    await tx.query(
      `UPDATE activity_runs SET status = 'expired' WHERE user_id = $1 AND activity_slug = $2 AND status = 'active'`,
      [userId, slug],
    );
    const nonce = randomBytes(16).toString('base64url');
    const r = await tx.query<{ id: string; started_at: Date; expires_at: Date }>(
      `INSERT INTO activity_runs (user_id, activity_slug, nonce, state, started_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, started_at, expires_at`,
      [userId, slug, nonce, JSON.stringify(state), ctx.now(), new Date(ctx.now().getTime() + ttlMs)],
    );
    metrics.inc('activity_started_total', { activity: slug });
    const row = r.rows[0]!;
    return {
      runId: row.id,
      nonce,
      startedAt: row.started_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
    };
  });
}

/** Locks and validates a run for completion. Enforces ownership, nonce and one-time use. */
async function lockRun(
  ctx: AppContext,
  tx: Tx,
  userId: string,
  slug: JobSlug,
  runId: string,
  nonce: string,
  now: Date,
): Promise<RunRow> {
  const r = await tx.query<RunRow>(`SELECT * FROM activity_runs WHERE id = $1 FOR UPDATE`, [runId]);
  const run = r.rows[0];
  if (!run || run.user_id !== userId || run.activity_slug !== slug)
    throw notFound('That activity run does not exist.');
  if (!timingSafeStringEqual(run.nonce, nonce)) {
    // Recorded on a separate connection so the flag survives the rollback of this transaction.
    await raiseFlag(ctx.db, userId, 'forged_completion', 'high', 50, { runId, slug });
    await recordSecurityEvent(ctx, {
      source: 'api',
      category: 'anti_cheat',
      severity: 'high',
      action: 'forged_nonce',
      userId,
      routeOrRoom: slug,
      detail: { runId },
    });
    throw badRequest('invalid_nonce', 'This activity could not be verified.');
  }
  if (run.status !== 'active') throw conflict('run_closed', 'This activity has already ended.');
  if (run.expires_at.getTime() < now.getTime()) {
    await tx.query(`UPDATE activity_runs SET status = 'expired' WHERE id = $1`, [runId]);
    throw conflict('run_expired', 'Too slow! This activity timed out.');
  }
  return run;
}

async function finishRun(
  tx: Tx,
  run: RunRow,
  now: Date,
  outcome: {
    status: 'completed' | 'failed';
    result: Record<string, unknown>;
    coin: number;
    fame: number;
    reason: string;
  },
) {
  let ledgerId: number | null = null;
  if (outcome.coin > 0) {
    ledgerId = (
      await postLedger(tx, {
        userId: run.user_id,
        currency: 'coin',
        amount: outcome.coin,
        reason: outcome.reason,
        referenceId: run.id,
        idempotencyKey: `run:${run.id}:coin`,
        metadata: outcome.result,
      })
    ).id;
  }
  if (outcome.fame > 0) {
    await postLedger(tx, {
      userId: run.user_id,
      currency: 'fame',
      amount: outcome.fame,
      reason: outcome.reason,
      referenceId: run.id,
      idempotencyKey: `run:${run.id}:fame`,
    });
  }
  await tx.query(
    `UPDATE activity_runs SET status = $2, completed_at = $3, result = $4, reward_ledger_id = $5 WHERE id = $1`,
    [run.id, outcome.status, now, JSON.stringify(outcome.result), ledgerId],
  );
  metrics.inc('activity_finished_total', { activity: run.activity_slug, status: outcome.status });
  if (outcome.status === 'completed') {
    if (run.activity_slug === 'fishing' || run.activity_slug === 'delivery' || run.activity_slug === 'cafe') {
      await completeOnboardingStep(tx, run.user_id, run.activity_slug);
    }
    await checkTimingPatterns(tx, run.user_id, run.activity_slug);
  }
}

// ---------------------------------------------------------------- fishing

export async function startFishing(ctx: AppContext, userId: string, options?: { castPowerRatio?: number }) {
  const cfg = await activityConfig(ctx.db, 'fishing');

  // Prevent rapid shadow-sniping / cast-cancel reroll loops in live play.
  if (ctx.config.SECURITY_RATE_LIMIT_SCALE <= 1) {
    const cd = await ctx.redis.set(`sec:fish_cd:${userId}`, '1', 'PX', 1200, 'NX').catch(() => 'OK');
    if (!cd) {
      throw new AppError(
        429,
        'rate_limited',
        'Bạn thả cần quá nhanh — hãy đợi giây lát rồi thử lại nhé.',
        { retryAfterSec: 2, bucket: 'api.activity.fishing' },
        2,
      );
    }
  }

  const pos = await ctx.positionOf(userId);
  const isOcean = Boolean(pos && pos.room === 'ocean');
  let equippedBoatId: string | null = null;

  if (!isOcean) {
    await requireAt(ctx, userId, 'pier');
  } else {
    // In ocean, player must have an equipped boat
    if (!pos || ctx.now().getTime() - pos.at >= 15_000) {
      throw new AppError(409, 'not_at_location', 'Hãy trở lại thuyền trước khi thả câu.');
    }
    const equippedBoatRes = await ctx.db.query<{ item_id: string }>(
      `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'boat'`,
      [userId],
    );
    const boatId = equippedBoatRes.rows[0]?.item_id;
    if (!boatId || !Object.hasOwn(BOATS, boatId)) {
      throw new AppError(409, 'no_boat_equipped', 'Bạn cần trang bị thuyền trước khi câu cá ngoài khơi.');
    }
    equippedBoatId = boatId;
    const boat = BOATS[boatId];
    // Check if in abyssal trench without tier 4 boat
    const oceanZone = pos ? oceanZoneAt(pos.x, pos.y) : null;
    if (oceanZone === 'abyssal_trench' && boat?.seaZoneAccess !== 'abyss') {
      throw new AppError(
        409,
        'abyss_access_denied',
        'Dòng chảy ở đây rất mạnh. Hãy trang bị thuyền có thể vào Rãnh Biển Sâu để câu cá.',
      );
    }
  }

  // Authoritative check on equipped rod
  const equippedRodRes = await ctx.db.query<{ item_id: string }>(
    `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'rod'`,
    [userId],
  );
  const equippedRodId = equippedRodRes.rows[0]?.item_id ?? 'rod_twig';
  const rod: RodConfig = FISHING_RODS[equippedRodId] ?? FISHING_RODS['rod_twig']!;

  // Reaction window adjusted by rod quality
  const conditions = fishingConditions(await worldWeather(ctx));
  const perk = equippedBoatId ? BOATS[equippedBoatId]?.perk : undefined;
  const baseWindowMs = Math.max(
    700,
    Math.round((cfg.reactionWindowMs + (rod.reactionBonusMs ?? 0)) * conditions.reactionMultiplier),
  );
  const reactionWindowMs = baseWindowMs + (perk?.kind === 'moonlight' ? perk.reactionMs : 0);

  // Pre-roll fish candidate for authoritative shadow tier
  const oceanZone = isOcean && pos ? oceanZoneAt(pos.x, pos.y) : null;
  const ground = fishingGround(isOcean ? (oceanZone ?? 'angler_dock') : 'town_pond');
  const strayed = !isOcean && ctx.rng() < POND_STRONG_CHANCE * conditions.rareWeightMultiplier;
  const fishTable = strayed ? pondStrongFish() : ground.fish;
  const seaZoneBonus = ground.bonus;
  const pendingFish = rollFish(
    ctx.rng,
    0,
    reactionWindowMs,
    fishForConditions(fishTable, conditions),
    rod.shadowBonus + seaZoneBonus,
  );

  // Read current size overrides, species shadow overrides, and behavior config from settings
  const settingsRes = await ctx.db.query<{ key: string; value: unknown }>(
    `SELECT key, value FROM settings WHERE key IN ('fish_sizes', 'fish_species_shadows', 'fishing_behavior_config')`,
  );
  let sizeOverrides: Record<string, { minSizeCm: number; maxSizeCm: number }> = {};
  let speciesShadowOverrides: Record<string, ShadowTierOverride> = {};
  let behaviorConfig: FishingBehaviorConfig = { ...DEFAULT_FISHING_BEHAVIOR_CONFIG };
  for (const row of settingsRes.rows) {
    try {
      const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
      if (row.key === 'fish_sizes' && parsed && typeof parsed === 'object') {
        sizeOverrides = parsed as Record<string, { minSizeCm: number; maxSizeCm: number }>;
      } else if (row.key === 'fish_species_shadows' && parsed && typeof parsed === 'object') {
        speciesShadowOverrides = parsed as Record<string, ShadowTierOverride>;
      } else if (row.key === 'fishing_behavior_config' && parsed && typeof parsed === 'object') {
        behaviorConfig = {
          ...DEFAULT_FISHING_BEHAVIOR_CONFIG,
          ...(parsed as Partial<FishingBehaviorConfig>),
        };
      }
    } catch {
      // ignore json parse error
    }
  }
  const fishOverride = sizeOverrides[pendingFish.id];
  const effectiveFish = fishOverride
    ? { ...pendingFish, minSizeCm: fishOverride.minSizeCm, maxSizeCm: fishOverride.maxSizeCm }
    : pendingFish;
  const calculatedSize = calculateFishSize(ctx.rng, effectiveFish);
  const shadowTier = getFishShadowTier(calculatedSize.sizeCm, pendingFish.rarity, pendingFish.habitat);
  const customShadow = speciesShadowOverrides[pendingFish.id] ?? null;
  const archetype: FishArchetype = getFishArchetype(effectiveFish);
  const archDef = FISH_ARCHETYPE_REGISTRY[archetype];

  // Authoritative bite sequence with personality modifiers on non-common species
  let minNibbles = Math.max(0, behaviorConfig.minNibbles);
  let maxNibbles = Math.max(minNibbles, behaviorConfig.maxNibbles);
  if (effectiveFish.rarity !== 'common') {
    if (archetype === 'aggressive') {
      minNibbles = Math.min(minNibbles, 1);
      maxNibbles = Math.max(minNibbles, Math.min(maxNibbles, 3));
    } else if (archetype === 'timid') {
      minNibbles += 1;
      maxNibbles += 1;
    }
  }
  const nibbleCount =
    minNibbles === maxNibbles
      ? minNibbles
      : minNibbles + Math.floor(ctx.rng() * (maxNibbles - minNibbles + 1));

  const minDelay = Math.max(500, behaviorConfig.shadowDelayMinMs);
  const maxDelay = Math.max(minDelay, behaviorConfig.shadowDelayMaxMs);
  const rawShadowDelayMs =
    minDelay === maxDelay ? minDelay : minDelay + Math.floor(ctx.rng() * (maxDelay - minDelay + 1));

  const speedFactor = 1 - (rod.biteSpeedBonus ?? 0);
  const sonarFactor = perk?.kind === 'sonar' ? 1 - perk.reductionPct / 100 : 1;
  const shadowDelayMs = Math.round(rawShadowDelayMs * speedFactor * conditions.waitMultiplier * sonarFactor);
  const effectiveBehavior: FishingBehaviorConfig = {
    ...behaviorConfig,
    retreatDistancePx: Math.round(behaviorConfig.retreatDistancePx * archDef.retreatMultiplier),
    dashSpeedFactor: Math.round(behaviorConfig.dashSpeedFactor * archDef.dashSpeedMultiplier * 100) / 100,
  };
  const { nibbleOffsetsMs, nibbleOrbitTurns, fakeoutIndices, biteInMs } = rollFishingSequence(
    ctx.rng,
    shadowDelayMs,
    nibbleCount,
    effectiveFish.rarity === 'common' ? behaviorConfig : effectiveBehavior,
    archetype,
  );
  const biteAt = ctx.now().getTime() + biteInMs;

  const reelingSeed = Math.floor(ctx.rng() * 0x7fffffff) + 1;
  const tensionPlan = createTensionFightPlan({
    seed: reelingSeed,
    fish: effectiveFish,
    rod,
  });
  const castTarget = computePowerCastTarget({
    isOcean,
    selfX: pos?.x ?? 1232,
    selfY: pos?.y ?? 800,
    powerRatio: options?.castPowerRatio,
    maxRangePx: rod.castRangePx,
    boatId: equippedBoatId,
  });
  const maxMinigameWindowMs = tensionPlan.requiresMinigame
    ? tensionPlan.maxDurationMs
    : REELING_MASH_ALLOWANCE_MS;

  const runTtlMs = Math.max(
    cfg.runTtlMs,
    biteInMs + reactionWindowMs + maxMinigameWindowMs + LATENCY_GRACE_MS + 2000,
  );
  const run = await startRun(ctx, userId, 'fishing', runTtlMs, {
    biteAt,
    pendingFishId: pendingFish.id,
    shadowTier,
    customShadow,
    archetype,
    fakeoutIndices,
    tensionPlan,
    castTarget,
    nibbleCount,
    nibbleOffsetsMs,
    nibbleOrbitTurns,
    behaviorConfig: effectiveBehavior,
    equippedRodId,
    reactionWindowMs,
    isOcean,
    oceanZone,
    conditions,
  });

  return {
    ...run,
    biteInMs,
    equippedBoatId,
    reactionWindowMs,
    shadowTier,
    customShadow,
    archetype,
    fakeoutIndices,
    tensionPlan,
    castTarget,
    nibbleCount,
    shadowDelayMs,
    nibbleOffsetsMs,
    nibbleOrbitTurns,
    behavior: effectiveBehavior,
    equippedRod: rod,
    conditions,
  };
}

export async function startMythicFishHook(ctx: AppContext, userId: string) {
  const equippedRodRes = await ctx.db.query<{ item_id: string }>(
    `SELECT item_id FROM inventory_items WHERE user_id = $1 AND equipped_slot = 'rod'`,
    [userId],
  );
  const equippedRodId = equippedRodRes.rows[0]?.item_id ?? 'rod_twig';
  const rod: RodConfig = FISHING_RODS[equippedRodId] ?? FISHING_RODS['rod_twig']!;

  const profileRes = await ctx.db.query<{ display_name: string }>(
    `SELECT display_name FROM profiles WHERE user_id = $1`,
    [userId],
  );
  const userName = profileRes.rows[0]?.display_name ?? 'Cần Thủ';
  const seed = Math.floor(ctx.rng() * 0x7fffffff) + 1;

  const locked = await lockMythicFishForHook({
    ctx,
    userId,
    userName,
    rod,
    seed,
  });

  const nowMs = ctx.now().getTime();
  const reactionWindowMs = 2200;
  const runTtlMs = locked.tensionPlan.maxDurationMs + reactionWindowMs + LATENCY_GRACE_MS + 4000;
  const run = await startRun(ctx, userId, 'fishing', runTtlMs, {
    biteAt: nowMs,
    pendingFishId: locked.species.id,
    shadowTier: locked.event.shadowTier,
    customShadow: locked.event.customShadow,
    archetype: getFishArchetype(locked.species),
    tensionPlan: locked.tensionPlan,
    equippedRodId,
    reactionWindowMs,
    isMythicEvent: true,
    mythicEventId: locked.event.eventId,
  });

  return {
    ...run,
    event: locked.event,
    speciesId: locked.species.id,
    speciesName: locked.species.name,
    shadowTier: locked.event.shadowTier,
    customShadow: locked.event.customShadow,
    tensionPlan: locked.tensionPlan,
    equippedRod: rod,
  };
}

/** Network grace added to the reaction window so real players with latency are not punished. */
const LATENCY_GRACE_MS = 400;
/**
 * Extra allowance for the post-hook minigame. Task 58 — Thrash & Reel alternates hold/release
 * phases for several seconds after the hook, so the completion call lands well past the bite
 * reaction window. Waiting gains nothing (the fish was pre-rolled at start), it just plays out.
 */
const REELING_MASH_ALLOWANCE_MS = 15000;

export async function completeFishing(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  tensionTelemetry?: TensionTelemetryPayload,
) {
  const cfg = await activityConfig(ctx.db, 'fishing');
  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'fishing', runId, nonce, now);
    const biteAt = Number(run.state.biteAt);
    const stateWindowMs = Number(run.state.reactionWindowMs) || cfg.reactionWindowMs;
    const isMythicEvent = Boolean(run.state.isMythicEvent);
    const mythicEventId = (run.state.mythicEventId as string | undefined) ?? '';
    const storedPlan = run.state.tensionPlan as TensionFightPlan | undefined;
    const maxFightWindowMs = storedPlan?.requiresMinigame
      ? storedPlan.maxDurationMs + 1500
      : REELING_MASH_ALLOWANCE_MS;

    const profileRes = await tx.query<{ display_name: string }>(
      `SELECT display_name FROM profiles WHERE user_id = $1`,
      [userId],
    );
    const userName = profileRes.rows[0]?.display_name ?? 'Cần Thủ';

    const reactionMs = now.getTime() - biteAt;
    if (reactionMs < 0) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'too_early' },
        coin: 0,
        fame: 0,
        reason: 'fishing',
      });
      return {
        outcome: 'too_early' as const,
        message: 'Bạn đã giật cần quá sớm khi cá mới chỉ rỉa mồi! Lũ cá đang cười khúc khích.',
      };
    }
    if (reactionMs > stateWindowMs + maxFightWindowMs + LATENCY_GRACE_MS) {
      if (isMythicEvent && mythicEventId) {
        await releaseMythicFishOnFail({
          ctx,
          eventId: mythicEventId,
          userId,
          userName,
          reason: 'timeout',
        });
      }
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'got_away', reactionMs },
        coin: 0,
        fame: 0,
        reason: 'fishing',
      });
      return {
        outcome: 'got_away' as const,
        message:
          'Cá đã giằng co giật đứt dây trốn thoát! Lần sau hãy căn nhịp giữ - nhả Space dứt khoát hơn nhé.',
      };
    }

    if (storedPlan?.requiresMinigame) {
      if (tensionTelemetry) {
        const sim = simulateTensionFight(storedPlan, tensionTelemetry);
        if (sim.outcome !== 'caught') {
          if (isMythicEvent && mythicEventId) {
            await releaseMythicFishOnFail({
              ctx,
              eventId: mythicEventId,
              userId,
              userName,
              reason: sim.outcome === 'line_snapped' ? 'line_snapped' : 'escaped',
            });
          }
          const outCode = sim.outcome === 'line_snapped' ? ('line_snapped' as const) : ('escaped' as const);
          await finishRun(tx, run, now, {
            status: 'failed',
            result: { outcome: outCode, reactionMs, peakTension: sim.peakTension },
            coin: 0,
            fame: 0,
            reason: 'fishing',
          });
          return {
            outcome: outCode,
            message:
              sim.outcome === 'line_snapped'
                ? 'Dây câu quá căng đã nổ đứt phựt! Hãy nhả phím Space kịp lúc khi cá vùng giãy đỏ!'
                : 'Lực kéo bị tuột hết nên cá đã lặn thoát! Hãy giữ Space thu dây ngay khi cá mệt xanh.',
          };
        }
        // Reject impossible instant catches where claimed fight duration exceeds actual server elapsed time.
        const minFightElapsedMs = Math.max(0, sim.simulatedMs - LATENCY_GRACE_MS);
        if (reactionMs < minFightElapsedMs) {
          if (isMythicEvent && mythicEventId) {
            await releaseMythicFishOnFail({
              ctx,
              eventId: mythicEventId,
              userId,
              userName,
              reason: 'escaped',
            }).catch(() => undefined);
          }
          await raiseFlag(ctx.db, userId, 'impossible_speed', 'high', 50, {
            runId,
            slug: 'fishing',
            reactionMs,
            claimedFightMs: sim.simulatedMs,
          });
          await recordSecurityEvent(ctx, {
            source: 'api',
            category: 'anti_cheat',
            severity: 'high',
            action: 'fishing_instant_catch',
            userId,
            routeOrRoom: 'fishing',
            detail: { runId, reactionMs, claimedFightMs: sim.simulatedMs },
          });
          await finishRun(tx, run, now, {
            status: 'failed',
            result: { outcome: 'rejected', reactionMs, claimedFightMs: sim.simulatedMs },
            coin: 0,
            fame: 0,
            reason: 'fishing',
          });
          return {
            outcome: 'got_away' as const,
            message: 'Thời gian kéo cá không hợp lệ nên cá đã tuột khỏi lưỡi câu.',
          };
        }
      } else if (ctx.config.NODE_ENV !== 'test') {
        if (isMythicEvent && mythicEventId) {
          await releaseMythicFishOnFail({
            ctx,
            eventId: mythicEventId,
            userId,
            userName,
            reason: 'escaped',
          });
        }
        throw badRequest(
          'tension_telemetry_required',
          'Cần hoàn thành thử thách kéo căng dây cho cá quý hiếm.',
        );
      }
    }

    if (isMythicEvent && mythicEventId) {
      const claimed = await claimMythicFishCatch({
        ctx,
        eventId: mythicEventId,
        userId,
        userName,
      });
      const fish = claimed.species;

      const existing = await tx.query<{ max_size_cm: string }>(
        `SELECT max_size_cm FROM fish_journal WHERE user_id = $1 AND species_id = $2`,
        [userId, fish.id],
      );
      const isFirstCatch = existing.rows.length === 0;
      const currentMax = isFirstCatch ? 0 : parseFloat(existing.rows[0]!.max_size_cm);
      const isRecord = isFirstCatch || claimed.sizeCm > currentMax;

      await tx.query(
        `INSERT INTO fish_journal (user_id, species_id, count, max_size_cm, max_weight_kg, first_caught_at, last_caught_at)
         VALUES ($1, $2, 1, $3, $4, $5, $5)
         ON CONFLICT (user_id, species_id) DO UPDATE SET
           count = fish_journal.count + 1,
           max_size_cm = GREATEST(fish_journal.max_size_cm, EXCLUDED.max_size_cm),
           max_weight_kg = GREATEST(fish_journal.max_weight_kg, EXCLUDED.max_weight_kg),
           last_caught_at = EXCLUDED.last_caught_at`,
        [userId, fish.id, claimed.sizeCm, claimed.weightKg, now],
      );

      await tx.query(`UPDATE user_fish_inventory SET is_held = false WHERE user_id = $1`, [userId]);
      const invRes = await tx.query<{ id: string }>(
        `INSERT INTO user_fish_inventory (user_id, species_id, size_cm, weight_kg, size_category, is_held, caught_at)
         VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING id`,
        [userId, fish.id, claimed.sizeCm, claimed.weightKg, claimed.sizeCategory, now],
      );
      const backpackFishId = invRes.rows[0]?.id;
      await tx.query(
        'INSERT INTO fishing_catches(id,user_id,species_id,weight_kg,caught_at) VALUES($1,$2,$3,$4,$5)',
        [backpackFishId, userId, fish.id, claimed.weightKg, now],
      );

      const held = { speciesId: fish.id, sizeCm: claimed.sizeCm };
      await tx.query(`UPDATE profiles SET held_fish = $2, updated_at = now() WHERE user_id = $1`, [
        userId,
        JSON.stringify(held),
      ]);
      const appearance = await resolvedAppearance(tx, userId);
      await ctx.redis.publish('player:appearance', JSON.stringify({ userId, appearance }));

      await finishRun(tx, run, now, {
        status: 'completed',
        result: {
          outcome: 'caught',
          fish: fish.id,
          isMythicBoss: true,
          reactionMs,
          coin: claimed.coin,
          fame: claimed.fame,
          tired: false,
          sizeCm: claimed.sizeCm,
          weightKg: claimed.weightKg,
          sizeCategory: claimed.sizeCategory,
          shadowTier: claimed.event.shadowTier,
          customShadow: claimed.event.customShadow,
          isFirstCatch,
          isRecord,
          backpackFishId,
        },
        coin: claimed.coin,
        fame: claimed.fame,
        reason: 'fishing',
      });

      return {
        outcome: 'caught' as const,
        isMythicBoss: true,
        fish,
        reactionMs,
        coin: claimed.coin,
        fame: claimed.fame,
        tired: false,
        sizeCm: claimed.sizeCm,
        weightKg: claimed.weightKg,
        sizeCategory: claimed.sizeCategory,
        shadowTier: claimed.event.shadowTier,
        customShadow: claimed.event.customShadow,
        isFirstCatch,
        isRecord,
        backpackFishId,
        appearance,
        heldFish: held,
      };
    }

    const pendingId = (run.state.pendingFishId as string | undefined) ?? null;
    const fish =
      (pendingId ? FISH.find((f) => f.id === pendingId) : null) ??
      rollFish(ctx.rng, Math.max(0, reactionMs - LATENCY_GRACE_MS / 2), stateWindowMs);

    const fishSizesRes = await tx.query<{ value: unknown }>(
      `SELECT value FROM settings WHERE key = 'fish_sizes'`,
    );
    const rawSizes = fishSizesRes.rows[0]?.value;
    const sizeOverrides = (typeof rawSizes === 'string' ? JSON.parse(rawSizes) : rawSizes) as
      Record<string, { minSizeCm: number; maxSizeCm: number }> | undefined;
    const fishOverride = sizeOverrides?.[fish.id];
    const effectiveFish = fishOverride
      ? { ...fish, minSizeCm: fishOverride.minSizeCm, maxSizeCm: fishOverride.maxSizeCm }
      : fish;
    const size = calculateFishSize(ctx.rng, effectiveFish);
    const shadowTier =
      (run.state.shadowTier as FishShadowTier | undefined) ??
      getFishShadowTier(size.sizeCm, fish.rarity, fish.habitat);

    // Track compendium entry and personal size records
    const existing = await tx.query<{ max_size_cm: string }>(
      `SELECT max_size_cm FROM fish_journal WHERE user_id = $1 AND species_id = $2`,
      [userId, fish.id],
    );
    const isFirstCatch = existing.rows.length === 0;
    const currentMax = isFirstCatch ? 0 : parseFloat(existing.rows[0]!.max_size_cm);
    const isRecord = isFirstCatch || size.sizeCm > currentMax;

    await tx.query(
      `INSERT INTO fish_journal (user_id, species_id, count, max_size_cm, max_weight_kg, first_caught_at, last_caught_at)
       VALUES ($1, $2, 1, $3, $4, $5, $5)
       ON CONFLICT (user_id, species_id) DO UPDATE SET
         count = fish_journal.count + 1,
         max_size_cm = GREATEST(fish_journal.max_size_cm, EXCLUDED.max_size_cm),
         max_weight_kg = GREATEST(fish_journal.max_weight_kg, EXCLUDED.max_weight_kg),
         last_caught_at = EXCLUDED.last_caught_at`,
      [userId, fish.id, size.sizeCm, size.weightKg, now],
    );

    // Unhold any other fish currently in backpack
    await tx.query(`UPDATE user_fish_inventory SET is_held = false WHERE user_id = $1`, [userId]);

    // Add caught fish to user's backpack and mark it as held on hands
    const invRes = await tx.query<{ id: string }>(
      `INSERT INTO user_fish_inventory (user_id, species_id, size_cm, weight_kg, size_category, is_held, caught_at)
       VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING id`,
      [userId, fish.id, size.sizeCm, size.weightKg, size.sizeCategory, now],
    );
    const backpackFishId = invRes.rows[0]?.id;
    await tx.query(
      'INSERT INTO fishing_catches(id,user_id,species_id,weight_kg,caught_at) VALUES($1,$2,$3,$4,$5)',
      [backpackFishId, userId, fish.id, size.weightKg, now],
    );

    // Set held fish on profile and publish appearance
    const held = {
      speciesId: fish.id,
      sizeCm: size.sizeCm,
    };
    await tx.query(`UPDATE profiles SET held_fish = $2, updated_at = now() WHERE user_id = $1`, [
      userId,
      JSON.stringify(held),
    ]);

    const appearance = await resolvedAppearance(tx, userId);
    await ctx.redis.publish('player:appearance', JSON.stringify({ userId, appearance }));

    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'fishing', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(fish.coin, mult);
    const fame = mult < 1 ? 0 : fish.fame;
    const customShadow = (run.state.customShadow as ShadowTierOverride | null | undefined) ?? null;
    await finishRun(tx, run, now, {
      status: 'completed',
      result: {
        outcome: 'caught',
        fish: fish.id,
        reactionMs,
        coin,
        fame,
        tired: mult < 1,
        sizeCm: size.sizeCm,
        weightKg: size.weightKg,
        sizeCategory: size.sizeCategory,
        shadowTier,
        customShadow,
        isFirstCatch,
        isRecord,
        backpackFishId,
      },
      coin,
      fame,
      reason: 'fishing',
    });
    return {
      outcome: 'caught' as const,
      fish,
      reactionMs,
      coin,
      fame,
      tired: mult < 1,
      sizeCm: size.sizeCm,
      weightKg: size.weightKg,
      sizeCategory: size.sizeCategory,
      shadowTier,
      customShadow,
      isFirstCatch,
      isRecord,
      backpackFishId,
      appearance,
      heldFish: held,
    };
  });
}

// ---------------------------------------------------------------- delivery

export async function startDelivery(ctx: AppContext, userId: string) {
  const cfg = await activityConfig(ctx.db, 'delivery');
  await requireAt(ctx, userId, 'delivery');
  const destination = DELIVERY_DESTINATIONS[Math.floor(ctx.rng() * DELIVERY_DESTINATIONS.length)]!;
  const pkg = DELIVERY_PACKAGES[Math.floor(ctx.rng() * DELIVERY_PACKAGES.length)]!;
  const from = zoneCenter('delivery');
  const to = zoneCenter(destination);
  // Manhattan distance approximates walking around buildings.
  const distancePx = Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
  const limitMs = deliveryTimeLimitMs(distancePx / TILE, cfg.msPerTile, cfg.minTimeMs);
  // Account for Showroom vehicles (up to ~460 px/s) so legitimate fast drivers never trip impossible_travel
  const maxAllowedSpeed = Math.max(PLAYER_SPEED, 460);
  const minPossibleMs = Math.round(
    (Math.hypot(from.x - to.x, from.y - to.y) / maxAllowedSpeed) * 1000 * 0.72,
  );
  const run = await startRun(ctx, userId, 'delivery', limitMs + 5000, {
    destination,
    package: pkg,
    limitMs,
    minPossibleMs,
  });
  const zone = ZONES.find((z) => z.id === destination)!;
  return { ...run, destination, destinationLabel: zone.label, package: pkg, timeLimitMs: limitMs };
}

export async function completeDelivery(ctx: AppContext, userId: string, runId: string, nonce: string) {
  const cfg = await activityConfig(ctx.db, 'delivery');
  const pre = await ctx.db.query<{ state: { destination: ZoneId } }>(
    'SELECT state FROM activity_runs WHERE id = $1 AND user_id = $2',
    [runId, userId],
  );
  if (!pre.rows[0]) throw notFound('That activity run does not exist.');
  await requireAt(ctx, userId, pre.rows[0].state.destination);
  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'delivery', runId, nonce, now);
    const state = run.state as { destination: ZoneId; limitMs: number; minPossibleMs: number };
    const elapsedMs = now.getTime() - run.started_at.getTime();
    if (elapsedMs < state.minPossibleMs) {
      await raiseFlag(tx, userId, 'impossible_travel', 'high', 60, {
        runId,
        elapsedMs,
        minPossibleMs: state.minPossibleMs,
      });
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'rejected', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'delivery',
      });
      return {
        outcome: 'rejected' as const,
        elapsedMs,
        message: 'That delivery could not be verified, so no reward was paid.',
      };
    }
    const base = timedReward(cfg.baseCoin, cfg.maxBonusCoin, elapsedMs, state.limitMs);
    if (base === 0) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'late', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'delivery',
      });
      return {
        outcome: 'late' as const,
        elapsedMs,
        message: 'Late! The customer has already moved on with their life.',
      };
    }
    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'delivery', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(base, mult);
    const fame = mult < 1 ? 0 : cfg.fame;
    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'delivered', elapsedMs, coin, fame },
      coin,
      fame,
      reason: 'delivery',
    });
    return { outcome: 'delivered' as const, elapsedMs, coin, fame, tired: mult < 1 };
  });
}

// ---------------------------------------------------------------- cafe

export async function startCafe(ctx: AppContext, userId: string) {
  const cfg = await activityConfig(ctx.db, 'cafe');
  await requireAt(ctx, userId, 'cafe');
  const ids = CAFE_INGREDIENTS.map((i) => i.id);
  const order = Array.from({ length: cfg.steps }, () => ids[Math.floor(ctx.rng() * ids.length)]!);
  const customer = CAFE_CUSTOMERS[Math.floor(ctx.rng() * CAFE_CUSTOMERS.length)]!;
  const run = await startRun(ctx, userId, 'cafe', cfg.timeLimitMs + 3000, {
    order,
    limitMs: cfg.timeLimitMs,
  });
  return { ...run, customer, order, ingredients: CAFE_INGREDIENTS, timeLimitMs: cfg.timeLimitMs };
}

export async function completeCafe(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  sequence: string[],
) {
  const cfg = await activityConfig(ctx.db, 'cafe');
  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'cafe', runId, nonce, now);
    const state = run.state as { order: string[]; limitMs: number };
    const elapsedMs = now.getTime() - run.started_at.getTime();
    // Humans need at least ~250ms per ingredient to read and click; reject impossible bot speeds without paying.
    if (elapsedMs < state.order.length * 250) {
      await raiseFlag(ctx.db, userId, 'impossible_speed', 'medium', 30, {
        runId,
        elapsedMs,
        slug: 'cafe',
      });
      await recordSecurityEvent(ctx, {
        source: 'api',
        category: 'anti_cheat',
        severity: 'medium',
        action: 'cafe_impossible_speed',
        userId,
        routeOrRoom: 'cafe',
        detail: { runId, elapsedMs },
      });
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'too_fast', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cafe',
      });
      return {
        outcome: 'too_fast' as const,
        message: 'Pha chế nhanh vượt ngưỡng con người — đơn hàng không được tính.',
      };
    }
    const correct = sequence.length === state.order.length && sequence.every((s, i) => s === state.order[i]);
    if (!correct) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'wrong_order', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cafe',
      });
      return {
        outcome: 'wrong_order' as const,
        expected: state.order,
        message: 'The customer sips it, pauses, and slowly walks away.',
      };
    }
    const base = timedReward(cfg.baseCoin, cfg.maxBonusCoin, elapsedMs, state.limitMs);
    if (base === 0) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'late', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cafe',
      });
      return { outcome: 'late' as const, message: 'The customer fell asleep waiting. Nobody gets paid.' };
    }
    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'cafe', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(base, mult);
    const fame = mult < 1 ? 0 : cfg.fame;
    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'served', elapsedMs, coin, fame },
      coin,
      fame,
      reason: 'cafe',
    });
    return { outcome: 'served' as const, elapsedMs, coin, fame, tired: mult < 1 };
  });
}

export async function cancelRun(ctx: AppContext, userId: string, runId: string) {
  await ctx.db.query(
    `UPDATE activity_runs SET status = 'expired' WHERE id = $1 AND user_id = $2 AND status = 'active'`,
    [runId, userId],
  );
}

// ---------------------------------------------------------------- interior venue mini-games

async function interiorActivityConfig<K extends InteriorActivitySlug>(
  q: Queryable,
  slug: K,
): Promise<InteriorActivityConfig> {
  const defaults = INTERIOR_ACTIVITY_DEFAULT_CONFIGS[slug];
  const r = await q.query<{ config: Partial<InteriorActivityConfig>; enabled: boolean }>(
    'SELECT config, enabled FROM activities WHERE slug = $1',
    [slug],
  );
  const row = r.rows[0];
  if (row && !row.enabled) {
    throw new AppError(
      409,
      'activity_disabled',
      'Hoạt động này đang tạm bảo trì, bạn thử hoạt động khác nhé!',
    );
  }
  return { ...defaults, ...(row?.config ?? {}) };
}

async function requireInteriorRoom(
  ctx: AppContext,
  userId: string,
  room: InteriorVenueRoom,
  venueLabel: string,
): Promise<{ x: number; y: number }> {
  const pos = await ctx.positionOf(userId);
  const fresh =
    pos && ctx.now().getTime() - pos.at < 15_000 && (pos.room === room || pos.room.startsWith(`${room}:`));
  if (!fresh || !pos) {
    throw new AppError(
      409,
      'not_at_location',
      `Hãy bước vào ${venueLabel} trước khi bắt đầu hoạt động này nhé!`,
      { room },
    );
  }
  return { x: pos.x, y: pos.y };
}

// 1. Cơm Gà Xối Mỡ 68 Biên Hòa ('comga_fryer')
export async function startComgaActivity(ctx: AppContext, userId: string) {
  const cfg = await interiorActivityConfig(ctx.db, 'comga_fryer');
  await requireInteriorRoom(ctx, userId, 'comga', cfg.venueLabel);

  const order = COMGA_ORDERS[Math.floor(ctx.rng() * COMGA_ORDERS.length)]!;
  const rounds: ComgaRoundSpec[] = Array.from({ length: 3 }, (_, idx) => {
    const center = Math.round((0.32 + ctx.rng() * 0.42) * 1000) / 1000;
    return {
      round: idx + 1,
      sweetSpotCenter: center,
      sweetSpotWidth: order.sweetSpotWidth,
      sweepSpeedHz: Math.round((order.baseSweepHz + idx * 0.12) * 100) / 100,
    };
  });

  const run = await startRun(ctx, userId, 'comga_fryer', cfg.timeLimitMs + 5000, {
    orderId: order.id,
    rounds,
    preferredSauce: order.preferredSauce,
    limitMs: cfg.timeLimitMs,
  });

  return {
    ...run,
    order: {
      id: order.id,
      dishName: order.dishName,
      customer: order.customer,
      customerQuote: order.customerQuote,
      targetTempC: order.targetTempC,
      preferredSauce: order.preferredSauce,
    },
    sauces: COMGA_SAUCES,
    rounds,
    timeLimitMs: cfg.timeLimitMs,
  };
}

export async function completeComgaActivity(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  payload: { hitPositions?: number[]; hitOffsets?: number[]; chosenSauce: ComgaSauceId },
) {
  const cfg = await interiorActivityConfig(ctx.db, 'comga_fryer');
  await requireInteriorRoom(ctx, userId, 'comga', cfg.venueLabel);

  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'comga_fryer', runId, nonce, now);
    const state = run.state as {
      orderId: string;
      rounds: ComgaRoundSpec[];
      preferredSauce: ComgaSauceId;
      limitMs: number;
    };
    const elapsedMs = now.getTime() - run.started_at.getTime();

    if (elapsedMs < cfg.minElapsedMs) {
      if (elapsedMs < 1200) {
        await raiseFlag(tx, userId, 'impossible_speed', 'medium', 30, {
          runId,
          elapsedMs,
          slug: 'comga_fryer',
        });
      }
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'too_fast', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'comga_fryer',
      });
      return {
        outcome: 'too_fast' as const,
        goldenHits: 0,
        sauceMatched: false,
        coin: 0,
        fame: 0,
        message: 'Chảo dầu chưa kịp sôi già đã vớt gà lên rồi! Hãy canh đúng 3 nhịp nhiệt vàng nhé.',
      };
    }

    let goldenHits = 0;
    for (let i = 0; i < state.rounds.length; i++) {
      const r = state.rounds[i]!;
      const pos = payload.hitPositions?.[i];
      const off = payload.hitOffsets?.[i];
      if (typeof pos === 'number' && Number.isFinite(pos) && pos >= 0 && pos <= 1) {
        if (Math.abs(pos - r.sweetSpotCenter) <= r.sweetSpotWidth / 2 + 0.035) {
          goldenHits++;
        }
      } else if (typeof off === 'number' && Number.isFinite(off)) {
        if (Math.abs(off) <= r.sweetSpotWidth / 2 + 0.035) {
          goldenHits++;
        }
      }
    }
    const sauceMatched = payload.chosenSauce === state.preferredSauce;

    if (goldenHits === 0) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'underdone', elapsedMs, goldenHits, sauceMatched },
        coin: 0,
        fame: 0,
        reason: 'comga_fryer',
      });
      return {
        outcome: 'underdone' as const,
        goldenHits: 0,
        sauceMatched,
        coin: 0,
        fame: 0,
        message: 'Chưa trúng vùng nhiệt vàng 180°C nào! Canh kim đo đi vào dải vàng giòn rồi nhấn Space nhé.',
      };
    }

    const hitRatio = goldenHits / state.rounds.length;
    const qualityRatio = hitRatio * 0.75 + (sauceMatched ? 0.25 : 0);
    const rawCoin = Math.round(cfg.baseCoin * (0.65 + 0.35 * hitRatio) + cfg.maxBonusCoin * qualityRatio);
    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'comga_fryer', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(rawCoin, mult);
    const fame = mult < 1 ? 0 : goldenHits === 3 && sauceMatched ? cfg.fame : Math.max(1, cfg.fame - 1);

    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'crispy', elapsedMs, goldenHits, sauceMatched, coin, fame },
      coin,
      fame,
      reason: 'comga_fryer',
    });

    const chefComment =
      goldenHits === 3 && sauceMatched
        ? 'Anh Sáu vỗ đùi cái đét: "Da gà giòn rụm vàng ươm, đúng nước chấm tủ luôn, 10 điểm!"'
        : goldenHits >= 2
          ? 'Anh Sáu gật gù: "Mẻ gà xối mỡ thơm phức, khách tấm tắc khen ngon!"'
          : 'Anh Sáu khích lệ: "Tạm ổn rồi đó em, lần sau canh lửa chuẩn thêm nhịp nữa là hết nước chấm!"';

    return {
      outcome: 'crispy' as const,
      goldenHits,
      sauceMatched,
      elapsedMs,
      coin,
      fame,
      tired: mult < 1,
      message: chefComment,
    };
  });
}

// 2. Cyber Game HNT Trảng Dài ('cyber_esports')
export async function startCyberActivity(ctx: AppContext, userId: string) {
  const cfg = await interiorActivityConfig(ctx.db, 'cyber_esports');
  await requireInteriorRoom(ctx, userId, 'cybernet', cfg.venueLabel);

  const drill = CYBER_DRILLS[Math.floor(ctx.rng() * CYBER_DRILLS.length)]!;
  const targets: CyberTargetSpec[] = [];
  let prevCell = -1;
  const totalCells = drill.gridCols * drill.gridRows;

  for (let i = 0; i < drill.targetCount; i++) {
    let cell = Math.floor(ctx.rng() * totalCells);
    if (cell === prevCell) {
      cell = (cell + 1 + Math.floor(ctx.rng() * (totalCells - 1))) % totalCells;
    }
    prevCell = cell;
    const col = cell % drill.gridCols;
    const row = Math.floor(cell / drill.gridCols);
    const jitterX = (ctx.rng() - 0.5) * 0.08;
    const jitterY = (ctx.rng() - 0.5) * 0.08;
    targets.push({
      id: i,
      col,
      row,
      normX: Math.round(((col + 0.5) / drill.gridCols + jitterX) * 1000) / 1000,
      normY: Math.round(((row + 0.5) / drill.gridRows + jitterY) * 1000) / 1000,
    });
  }

  const run = await startRun(ctx, userId, 'cyber_esports', cfg.timeLimitMs + 5000, {
    drillId: drill.id,
    targets,
    windowMs: drill.windowMs,
    limitMs: cfg.timeLimitMs,
  });

  return {
    ...run,
    drill,
    targets,
    timeLimitMs: cfg.timeLimitMs,
  };
}

export async function completeCyberActivity(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  payload: { hits: { id: number; col: number; reactionMs: number }[] },
) {
  const cfg = await interiorActivityConfig(ctx.db, 'cyber_esports');
  await requireInteriorRoom(ctx, userId, 'cybernet', cfg.venueLabel);

  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'cyber_esports', runId, nonce, now);
    const state = run.state as {
      drillId: string;
      targets: CyberTargetSpec[];
      windowMs: number;
      limitMs: number;
    };
    const elapsedMs = now.getTime() - run.started_at.getTime();

    if (elapsedMs < cfg.minElapsedMs) {
      await raiseFlag(tx, userId, 'impossible_speed', 'medium', 35, {
        runId,
        elapsedMs,
        slug: 'cyber_esports',
      });
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'rejected', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cyber_esports',
      });
      return {
        outcome: 'rejected' as const,
        score: 0,
        total: state.targets.length,
        rank: 'C' as const,
        coin: 0,
        fame: 0,
        message: 'Hệ thống chống gian lận HNT 280Hz từ chối kết quả do thao tác nhanh bất thường!',
      };
    }

    const seen = new Set<number>();
    const validReactions: number[] = [];
    for (const h of payload.hits) {
      if (seen.has(h.id)) continue;
      const spec = state.targets.find((t) => t.id === h.id);
      if (!spec) continue;
      if (h.col === spec.col && h.reactionMs >= 70 && h.reactionMs <= state.windowMs + 450) {
        seen.add(h.id);
        validReactions.push(h.reactionMs);
      }
    }

    const score = validReactions.length;
    const totalReactionMs = validReactions.reduce((a, b) => a + b, 0);
    const avgReactionMs = score > 0 ? Math.round(totalReactionMs / score) : 0;

    if ((score >= 6 && avgReactionMs < 90) || (score >= 5 && totalReactionMs > elapsedMs + 2500)) {
      await raiseFlag(ctx.db, userId, 'impossible_speed', 'medium', 35, {
        runId,
        avgReactionMs,
        totalReactionMs,
        elapsedMs,
        slug: 'cyber_esports',
      });
      await recordSecurityEvent(ctx, {
        source: 'api',
        category: 'anti_cheat',
        severity: 'medium',
        action: 'cyber_reaction_tamper',
        userId,
        routeOrRoom: 'cyber_esports',
        detail: { runId, avgReactionMs, totalReactionMs, elapsedMs },
      });
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'rejected', avgReactionMs, totalReactionMs, elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cyber_esports',
      });
      return {
        outcome: 'rejected' as const,
        score: 0,
        total: state.targets.length,
        rank: 'C' as const,
        coin: 0,
        fame: 0,
        message: 'Dữ liệu phản xạ vượt ngưỡng hợp lệ — bài tập không được tính.',
      };
    }

    if (score < 5) {
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'missed', score, total: state.targets.length, elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'cyber_esports',
      });
      return {
        outcome: 'missed' as const,
        score,
        total: state.targets.length,
        rank: 'C' as const,
        avgReactionMs,
        coin: 0,
        fame: 0,
        message: `Bạn hạ được ${score}/${state.targets.length} mục tiêu (cần tối thiểu 5 bia). Khởi động cổ tay rồi bắn lại ván mới nhé!`,
      };
    }

    const rank: 'S' | 'A' | 'B' = score === state.targets.length ? 'S' : score >= 8 ? 'A' : 'B';
    const rawCoin = Math.round(
      cfg.baseCoin * (score / state.targets.length) +
        cfg.maxBonusCoin * Math.max(0, (score - 5) / Math.max(1, state.targets.length - 5)),
    );
    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'cyber_esports', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(rawCoin, mult);
    const fame = mult < 1 ? 0 : rank === 'S' ? cfg.fame : Math.max(1, cfg.fame - 1);

    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'victory', score, total: state.targets.length, rank, avgReactionMs, coin, fame },
      coin,
      fame,
      reason: 'cyber_esports',
    });

    return {
      outcome: 'victory' as const,
      score,
      total: state.targets.length,
      rank,
      avgReactionMs,
      elapsedMs,
      coin,
      fame,
      tired: mult < 1,
      message:
        rank === 'S'
          ? 'Bảo Staff trầm trồ: "10/10 tuyệt đối! Pha vẩy tâm 280Hz khét lẹt hội viên VIP ơi!"'
          : `Hoàn thành hạng ${rank} (${score}/${state.targets.length} mục tiêu · TB ${avgReactionMs}ms)!`,
    };
  });
}

// 3. Văn Phòng Công Ty VietProDev ('company_bugfix')
export async function startCompanyActivity(ctx: AppContext, userId: string) {
  const cfg = await interiorActivityConfig(ctx.db, 'company_bugfix');
  await requireInteriorRoom(ctx, userId, 'company', cfg.venueLabel);

  const incident = COMPANY_INCIDENTS[Math.floor(ctx.rng() * COMPANY_INCIDENTS.length)]!;
  const cards = [...incident.orderedSteps];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(ctx.rng() * (i + 1));
    const tmp = cards[i]!;
    cards[i] = cards[j]!;
    cards[j] = tmp;
  }
  // Ensure cards are visibly shuffled so it's always an engaging puzzle
  if (cards.every((c, idx) => c.id === incident.orderedSteps[idx]?.id)) {
    const first = cards[0]!;
    cards[0] = cards[2]!;
    cards[2] = first;
  }

  const expectedStepIds = incident.orderedSteps.map((s) => s.id);
  const run = await startRun(ctx, userId, 'company_bugfix', cfg.timeLimitMs + 5000, {
    incidentId: incident.id,
    expectedStepIds,
    limitMs: cfg.timeLimitMs,
  });

  return {
    ...run,
    incident: {
      id: incident.id,
      title: incident.title,
      severity: incident.severity,
      reporter: incident.reporter,
      symptom: incident.symptom,
    },
    cards,
    timeLimitMs: cfg.timeLimitMs,
  };
}

export async function completeCompanyActivity(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  payload: { selectedStepIds: string[] },
) {
  const cfg = await interiorActivityConfig(ctx.db, 'company_bugfix');
  await requireInteriorRoom(ctx, userId, 'company', cfg.venueLabel);

  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'company_bugfix', runId, nonce, now);
    const state = run.state as {
      incidentId: string;
      expectedStepIds: string[];
      limitMs: number;
    };
    const elapsedMs = now.getTime() - run.started_at.getTime();

    if (elapsedMs < cfg.minElapsedMs) {
      if (elapsedMs < 1000) {
        await raiseFlag(tx, userId, 'impossible_speed', 'medium', 30, {
          runId,
          elapsedMs,
          slug: 'company_bugfix',
        });
      }
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'too_fast', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'company_bugfix',
      });
      return {
        outcome: 'too_fast' as const,
        coin: 0,
        fame: 0,
        message: 'Bạn bấm nhanh quá khi chưa kịp đọc log hệ thống! Thử bình tĩnh xử lý lại nhé.',
      };
    }

    const correct =
      payload.selectedStepIds.length === state.expectedStepIds.length &&
      payload.selectedStepIds.every((id, idx) => id === state.expectedStepIds[idx]);

    if (!correct) {
      const incident = COMPANY_INCIDENTS.find((inc) => inc.id === state.incidentId);
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'wrong_order', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'company_bugfix',
      });
      return {
        outcome: 'wrong_order' as const,
        expectedSteps: incident?.orderedSteps ?? [],
        coin: 0,
        fame: 0,
        message: 'Chạy ngược quy trình khôi phục khiến Pod báo đỏ! Xem gợi ý thứ tự chuẩn bên dưới nhé.',
      };
    }

    const base = timedReward(cfg.baseCoin, cfg.maxBonusCoin, elapsedMs, state.limitMs) || cfg.baseCoin;
    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'company_bugfix', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(base, mult);
    const fame = mult < 1 ? 0 : cfg.fame;

    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'resolved', elapsedMs, coin, fame },
      coin,
      fame,
      reason: 'company_bugfix',
    });

    return {
      outcome: 'resolved' as const,
      elapsedMs,
      coin,
      fame,
      tired: mult < 1,
      message:
        'Đèn Server Rack xanh mướt trở lại! Cả phòng VietProDev vỗ tay: "Cứu tinh của Sprint đây rồi!"',
    };
  });
}

// 4. Đại Học Công Nghệ Đồng Nai DNTU ('dntu_scholar')
export async function startDntuActivity(ctx: AppContext, userId: string) {
  const cfg = await interiorActivityConfig(ctx.db, 'dntu_scholar');
  await requireInteriorRoom(ctx, userId, 'university', cfg.venueLabel);

  const pool = [...DNTU_QUESTION_BANK];
  const pickedCount = 3;
  for (let i = 0; i < pickedCount; i++) {
    const j = i + Math.floor(ctx.rng() * (pool.length - i));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  const picked = pool.slice(0, pickedCount);

  const run = await startRun(ctx, userId, 'dntu_scholar', cfg.timeLimitMs + 5000, {
    questionIds: picked.map((q) => q.id),
    limitMs: cfg.timeLimitMs,
  });

  return {
    ...run,
    questions: picked.map(toClientDntuQuestion),
    timeLimitMs: cfg.timeLimitMs,
  };
}

export async function completeDntuActivity(
  ctx: AppContext,
  userId: string,
  runId: string,
  nonce: string,
  payload: { answers: number[] },
) {
  const cfg = await interiorActivityConfig(ctx.db, 'dntu_scholar');
  await requireInteriorRoom(ctx, userId, 'university', cfg.venueLabel);

  return withTx(ctx.db, async (tx) => {
    const now = ctx.now();
    const run = await lockRun(ctx, tx, userId, 'dntu_scholar', runId, nonce, now);
    const state = run.state as {
      questionIds: string[];
      limitMs: number;
    };
    const elapsedMs = now.getTime() - run.started_at.getTime();

    if (elapsedMs < cfg.minElapsedMs) {
      if (elapsedMs < 1100) {
        await raiseFlag(tx, userId, 'impossible_speed', 'medium', 30, {
          runId,
          elapsedMs,
          slug: 'dntu_scholar',
        });
      }
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'too_fast', elapsedMs },
        coin: 0,
        fame: 0,
        reason: 'dntu_scholar',
      });
      return {
        outcome: 'too_fast' as const,
        correctCount: 0,
        total: state.questionIds.length,
        coin: 0,
        fame: 0,
        review: [],
        message: 'Thầy Tân nhắc nhẹ: Đọc hết câu hỏi trước khi nộp bài vấn đáp nhé em!',
      };
    }

    const questions = state.questionIds.map(
      (id) => DNTU_QUESTION_BANK.find((q) => q.id === id) ?? DNTU_QUESTION_BANK[0]!,
    );
    const review = questions.map((q, idx) => {
      const chosenIndex = payload.answers[idx] ?? -1;
      return {
        id: q.id,
        question: q.question,
        chosenIndex,
        correctIndex: q.correctIndex,
        correct: chosenIndex === q.correctIndex,
        correctOption: q.options[q.correctIndex],
        explanation: q.explanation,
      };
    });

    const correctCount = review.filter((r) => r.correct).length;
    if (correctCount === 0) {
      // Zero-Dead-End: 0/3 does not consume dailySoftCap and shows friendly explanations to retry immediately!
      await finishRun(tx, run, now, {
        status: 'failed',
        result: { outcome: 'retry', elapsedMs, correctCount: 0 },
        coin: 0,
        fame: 0,
        reason: 'dntu_scholar',
      });
      return {
        outcome: 'retry' as const,
        grade: 'Ôn Tập Thêm',
        correctCount: 0,
        total: questions.length,
        elapsedMs,
        coin: 0,
        fame: 0,
        review,
        message:
          'Thầy Tân mỉm cười khích lệ: "Chưa trúng câu nào rồi, em xem giải thích bên dưới rồi thi lại liền nhé!"',
      };
    }

    let rawCoin = 16;
    let rawFame = 1;
    let grade = 'Khuyến Học';
    let teacherFeedback =
      'Thầy Tân gật đầu: "Nắm được ý cơ bản rồi, nhận suất thưởng Khuyến Học cố gắng thêm nhé!"';

    if (correctCount === 3) {
      rawCoin = timedReward(cfg.baseCoin, cfg.maxBonusCoin, elapsedMs, state.limitMs) || cfg.baseCoin;
      rawFame = cfg.fame;
      grade = 'Học Bổng Thủ Khoa';
      teacherFeedback =
        'Thầy Tân vỗ tay rạng rỡ: "Xuất sắc 3/3! Trao ngay Học Bổng Thủ Khoa DNTU cho tân cử nhân tài năng!"';
    } else if (correctCount === 2) {
      rawCoin = 36;
      rawFame = 3;
      grade = 'Khá Giỏi';
      teacherFeedback = 'Thầy Tân khen ngợi: "Đạt loại Khá Giỏi 2/3 câu! Kiến thức thực tế rất vững vàng!"';
    }

    const mult = softCapMultiplier(
      await rewardedToday(tx, userId, 'dntu_scholar', now),
      cfg.dailySoftCap,
      cfg.overCapMultiplier,
    );
    const coin = applyMultiplier(rawCoin, mult);
    const fame = mult < 1 ? 0 : rawFame;

    await finishRun(tx, run, now, {
      status: 'completed',
      result: { outcome: 'graduated', grade, correctCount, elapsedMs, coin, fame },
      coin,
      fame,
      reason: 'dntu_scholar',
    });

    return {
      outcome: 'graduated' as const,
      grade,
      correctCount,
      total: questions.length,
      elapsedMs,
      coin,
      fame,
      tired: mult < 1,
      review,
      message: teacherFeedback,
    };
  });
}

export async function activitySummary(ctx: AppContext, userId: string) {
  const now = ctx.now();
  const rows = await ctx.db.query<{
    slug: string;
    enabled: boolean;
    config: Record<string, number>;
    today: number;
    total: number;
  }>(
    `SELECT a.slug, a.enabled, a.config,
            count(r.*) FILTER (WHERE r.completed_at >= $2)::int AS today,
            count(r.*)::int AS total
       FROM activities a
       LEFT JOIN activity_runs r ON r.activity_slug = a.slug AND r.user_id = $1 AND r.status = 'completed'
      WHERE a.type = 'job'
      GROUP BY a.slug, a.enabled, a.config
      ORDER BY a.slug`,
    [userId, startOfUtcDay(now)],
  );
  return rows.rows.map((r) => ({
    slug: r.slug,
    enabled: r.enabled,
    today: r.today,
    total: r.total,
    dailySoftCap: r.config.dailySoftCap ?? null,
  }));
}

export interface FishJournalEntry {
  speciesId: string;
  count: number;
  maxSizeCm: number;
  maxWeightKg: number;
  firstCaughtAt: string;
  lastCaughtAt: string;
}

export async function getFishJournal(ctx: AppContext, userId: string): Promise<FishJournalEntry[]> {
  const r = await ctx.db.query<{
    species_id: string;
    count: number;
    max_size_cm: string;
    max_weight_kg: string;
    first_caught_at: Date;
    last_caught_at: Date;
  }>(
    `SELECT species_id, count, max_size_cm, max_weight_kg, first_caught_at, last_caught_at
       FROM fish_journal
      WHERE user_id = $1
      ORDER BY last_caught_at DESC`,
    [userId],
  );
  return r.rows.map((row) => ({
    speciesId: row.species_id,
    count: row.count,
    maxSizeCm: parseFloat(row.max_size_cm),
    maxWeightKg: parseFloat(row.max_weight_kg),
    firstCaughtAt: row.first_caught_at.toISOString(),
    lastCaughtAt: row.last_caught_at.toISOString(),
  }));
}
