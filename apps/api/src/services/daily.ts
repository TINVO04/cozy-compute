import {
  DAILY_ACTIVITY_CHESTS,
  DAILY_QUESTS,
  STREAK_MILESTONES,
  daysBetweenDayKeys,
  vietnamDayString,
  type ChestMilestone,
  type DailyQuestId,
  type StreakTarget,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import type { Queryable, Tx } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import { gameplayAction } from './gameplay-actions.js';

interface QuestMetricsRow {
  fishing_today: number;
  town_jobs_today: number;
  interior_jobs_today: number;
  farm_care_today: number;
  social_today: number;
  cave_today: number;
}

interface StreakRow {
  user_id: string;
  current_streak: number;
  best_streak: number;
  cycle_started_day: string | null;
  last_qualified_day: string | null;
  grace_shields: number;
  unlocked_titles: unknown;
}

function parseUnlockedTitles(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Computes live server-authoritative progress for all 6 daily quests
 * within the current Vietnam calendar day `[startUtc, endUtc)`.
 */
async function computeQuestProgressMap(
  q: Queryable,
  userId: string,
  startUtc: Date,
  endUtc: Date,
): Promise<Record<DailyQuestId, number>> {
  const r = await q.query<QuestMetricsRow>(
    `SELECT
       (SELECT count(*)::int
          FROM fishing_catches
         WHERE user_id = $1 AND caught_at >= $2 AND caught_at < $3) AS fishing_today,
       (SELECT count(*)::int
          FROM activity_runs
         WHERE user_id = $1
           AND status = 'completed'
           AND activity_slug IN ('cafe', 'delivery')
           AND completed_at >= $2 AND completed_at < $3) AS town_jobs_today,
       (SELECT count(*)::int
          FROM activity_runs
         WHERE user_id = $1
           AND status = 'completed'
           AND activity_slug IN ('comga_fryer', 'cyber_esports', 'company_bugfix', 'vietprodev_horror', 'dntu_scholar')
           AND completed_at >= $2 AND completed_at < $3) AS interior_jobs_today,
       (
         (SELECT count(*)::int
            FROM ledger_entries
           WHERE user_id = $1
             AND reason_type IN (
               'farm_produce_sell',
               'farm_help',
               'farm_order_fulfill',
               'farm_shipping_sell',
               'farm_market_sell',
               'farm_market_ship'
             )
             AND created_at >= $2 AND created_at < $3)
         +
         (SELECT count(*)::int
            FROM gameplay_actions
           WHERE user_id = $1
             AND created_at >= $2 AND created_at < $3
             AND (
               fingerprint LIKE '%"kind":"collect"%'
               OR fingerprint LIKE '%"kind":"pond-harvest"%'
               OR fingerprint LIKE '%"kind":"pond-feed"%'
               OR fingerprint LIKE '%"kind":"raise"%'
             ))
         +
         (SELECT count(*)::int
            FROM farm_plots fp
            JOIN farms f ON f.id = fp.farm_id
           WHERE f.user_id = $1
             AND (
               (fp.planted_at >= $2 AND fp.planted_at < $3)
               OR (fp.watered_at >= $2 AND fp.watered_at < $3)
               OR (fp.growth_stage = 'empty' AND fp.is_tilled = true AND fp.updated_at >= $2 AND fp.updated_at < $3)
             ))
         +
         (SELECT count(*)::int
            FROM farm_animals fa
            JOIN farms f ON f.id = fa.farm_id
           WHERE f.user_id = $1
             AND (
               (fa.fed_at >= $2 AND fa.fed_at < $3 AND (fa.last_yield_at IS NULL OR fa.last_yield_at < $2))
               OR (fa.petted_at >= $2 AND fa.petted_at < $3)
             ))
         +
         (SELECT count(*)::int
            FROM farm_orchard_trees fot
            JOIN farms f ON f.id = fot.farm_id
           WHERE f.user_id = $1
             AND fot.last_harvest_at >= $2 AND fot.last_harvest_at < $3)
         +
         (SELECT count(*)::int
            FROM farm_artisan_jobs faj
            JOIN farms f ON f.id = faj.farm_id
           WHERE f.user_id = $1
             AND faj.status = 'collected'
             AND faj.updated_at >= $2 AND faj.updated_at < $3)
       )::int AS farm_care_today,
       (
         (SELECT count(*)::int
            FROM bida_matches
           WHERE (host_id = $1 OR guest_id = $1)
             AND finished_at >= $2 AND finished_at < $3)
         +
         (SELECT count(*)::int
            FROM guestbook_entries g
            JOIN apartments a ON a.id = g.apartment_id
           WHERE g.author_id = $1
             AND a.user_id <> $1
             AND g.created_at >= $2 AND g.created_at < $3)
         +
         (SELECT count(*)::int
            FROM resident_orders
           WHERE user_id = $1
             AND status = 'completed'
             AND completed_at >= $2 AND completed_at < $3)
         +
         (SELECT count(*)::int
            FROM gameplay_actions
           WHERE user_id = $1
             AND fingerprint LIKE 'vote:%'
             AND created_at >= $2 AND created_at < $3)
       )::int AS social_today,
       (SELECT count(*)::int
          FROM cave_clears
         WHERE user_id = $1 AND cleared_at >= $2 AND cleared_at < $3) AS cave_today`,
    [userId, startUtc, endUtc],
  );
  const row = r.rows[0]!;
  return {
    dq_checkin: 1,
    dq_fishing_3: row.fishing_today,
    dq_town_jobs_2: row.town_jobs_today,
    dq_interior_2: row.interior_jobs_today,
    dq_farm_care_2: row.farm_care_today,
    dq_social_1: row.social_today,
    dq_cave_1: row.cave_today,
  };
}

async function readOrInitStreak(q: Queryable, userId: string): Promise<StreakRow> {
  const existing = await q.query<StreakRow>(
    `SELECT user_id,
            current_streak,
            best_streak,
            cycle_started_day::text AS cycle_started_day,
            last_qualified_day::text AS last_qualified_day,
            grace_shields,
            unlocked_titles
       FROM daily_streaks
      WHERE user_id = $1`,
    [userId],
  );
  if (existing.rows[0]) return existing.rows[0];
  return {
    user_id: userId,
    current_streak: 0,
    best_streak: 0,
    cycle_started_day: null,
    last_qualified_day: null,
    grace_shields: 1,
    unlocked_titles: [],
  };
}

function projectStreakView(row: StreakRow, dayKey: string) {
  const unlockedTitles = parseUnlockedTitles(row.unlocked_titles);
  if (!row.last_qualified_day) {
    return {
      currentStreak: 0,
      bestStreak: row.best_streak,
      graceShields: row.grace_shields,
      maxGraceShields: 3,
      qualifiedToday: false,
      shieldPendingToday: false,
      cycleStartedDay: null as string | null,
      lastQualifiedDay: null as string | null,
      unlockedTitles,
    };
  }

  const gap = daysBetweenDayKeys(row.last_qualified_day, dayKey);
  if (gap <= 0) {
    return {
      currentStreak: row.current_streak,
      bestStreak: row.best_streak,
      graceShields: row.grace_shields,
      maxGraceShields: 3,
      qualifiedToday: true,
      shieldPendingToday: false,
      cycleStartedDay: row.cycle_started_day,
      lastQualifiedDay: row.last_qualified_day,
      unlockedTitles,
    };
  }
  if (gap === 1) {
    return {
      currentStreak: row.current_streak,
      bestStreak: row.best_streak,
      graceShields: row.grace_shields,
      maxGraceShields: 3,
      qualifiedToday: false,
      shieldPendingToday: false,
      cycleStartedDay: row.cycle_started_day,
      lastQualifiedDay: row.last_qualified_day,
      unlockedTitles,
    };
  }
  if (gap === 2 && row.grace_shields > 0) {
    return {
      currentStreak: row.current_streak,
      bestStreak: row.best_streak,
      graceShields: row.grace_shields,
      maxGraceShields: 3,
      qualifiedToday: false,
      shieldPendingToday: true,
      cycleStartedDay: row.cycle_started_day,
      lastQualifiedDay: row.last_qualified_day,
      unlockedTitles,
    };
  }
  // Streak expired (missed >= 2 days, or missed 1 day with 0 shields left)
  return {
    currentStreak: 0,
    bestStreak: row.best_streak,
    graceShields: row.grace_shields,
    maxGraceShields: 3,
    qualifiedToday: false,
    shieldPendingToday: false,
    cycleStartedDay: null as string | null,
    lastQualifiedDay: row.last_qualified_day,
    unlockedTitles,
  };
}

/**
 * Grants an exclusive item into `inventory_items` if the player doesn't own it yet;
 * otherwise converts to `duplicateFallbackCoin` so rewards never dead-end!
 */
async function grantExclusiveItemOrFallback(
  tx: Tx,
  userId: string,
  itemId: string,
  duplicateFallbackCoin: number,
): Promise<{ grantedItemId: string | null; fallbackCoin: number }> {
  // The balance first and the bag after it, as everywhere else, so that two of them never wait for each other.
  await tx.query('SELECT user_id FROM balances WHERE user_id = $1 FOR UPDATE', [userId]);
  const defCheck = await tx.query<{ id: string }>('SELECT id FROM item_definitions WHERE id = $1', [itemId]);
  if (!defCheck.rowCount) {
    return { grantedItemId: null, fallbackCoin: duplicateFallbackCoin };
  }
  const owned = await tx.query<{ quantity: number }>(
    'SELECT quantity FROM inventory_items WHERE user_id = $1 AND item_id = $2 FOR UPDATE',
    [userId, itemId],
  );
  if ((owned.rows[0]?.quantity ?? 0) > 0) {
    return { grantedItemId: null, fallbackCoin: duplicateFallbackCoin };
  }
  await tx.query(
    `INSERT INTO inventory_items (user_id, item_id, quantity)
     VALUES ($1, $2, 1)
     ON CONFLICT (user_id, item_id) DO UPDATE SET quantity = inventory_items.quantity + 1`,
    [userId, itemId],
  );
  return { grantedItemId: itemId, fallbackCoin: 0 };
}

const DAILY_HUB_CACHE_TTL_SEC = 12;

function dailyHubCacheKey(userId: string, dayKey: string): string {
  return `daily:hub:${userId}:${dayKey}`;
}

export async function invalidateDailyHubCache(
  ctx: AppContext,
  userId: string,
  dayKey?: string,
): Promise<void> {
  if (!ctx.redis || typeof ctx.redis.del !== 'function') return;
  const key = dailyHubCacheKey(userId, dayKey ?? vietnamDayString(ctx.now()).dayKey);
  await ctx.redis.del(key).catch(() => undefined);
}

export async function getDailyHubState(ctx: AppContext, userId: string) {
  const now = ctx.now();
  const { dayKey, startUtc, endUtc } = vietnamDayString(now);
  const useCache = ctx.config?.NODE_ENV !== 'test' && ctx.redis && typeof ctx.redis.get === 'function';
  const cacheKey = dailyHubCacheKey(userId, dayKey);
  if (useCache) {
    try {
      const cached = await ctx.redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch {
      // Cache read failure falls through to authoritative DB query
    }
  }

  const [progressMap, questClaimsRes, chestClaimsRes, streakRow] = await Promise.all([
    computeQuestProgressMap(ctx.db, userId, startUtc, endUtc),
    ctx.db.query<{ quest_id: string; activity_points: number }>(
      'SELECT quest_id, activity_points FROM daily_quest_claims WHERE user_id = $1 AND day_key = $2::date',
      [userId, dayKey],
    ),
    ctx.db.query<{ milestone: number; bonus_item_id: string | null; coin_awarded: number }>(
      'SELECT milestone, bonus_item_id, coin_awarded FROM daily_chest_claims WHERE user_id = $1 AND day_key = $2::date',
      [userId, dayKey],
    ),
    readOrInitStreak(ctx.db, userId),
  ]);

  const claimedQuestSet = new Set(questClaimsRes.rows.map((r) => r.quest_id));
  const totalPoints = questClaimsRes.rows.reduce((sum, r) => sum + r.activity_points, 0);
  const chestMap = new Map(chestClaimsRes.rows.map((r) => [r.milestone, r]));

  const streakView = projectStreakView(streakRow, dayKey);
  const claimedStreakSet = new Set<number>();
  if (streakView.cycleStartedDay) {
    const milestoneClaims = await ctx.db.query<{ streak_days: number }>(
      `SELECT streak_days FROM daily_streak_milestones
        WHERE user_id = $1 AND cycle_started_day = $2::date`,
      [userId, streakView.cycleStartedDay],
    );
    for (const m of milestoneClaims.rows) claimedStreakSet.add(m.streak_days);
  }

  const maxAvailablePoints = DAILY_QUESTS.reduce((sum, q) => sum + q.points, 0);

  const payload = {
    dayKey,
    resetsAtUtc: endUtc.toISOString(),
    totalPoints,
    maxChestPoints: 100,
    maxAvailablePoints,
    quests: DAILY_QUESTS.map((q) => {
      const raw = progressMap[q.id] ?? 0;
      const progress = Math.min(q.target, raw);
      const claimed = claimedQuestSet.has(q.id);
      return {
        ...q,
        progress,
        completed: progress >= q.target,
        claimed,
      };
    }),
    chests: DAILY_ACTIVITY_CHESTS.map((c) => {
      const claimRow = chestMap.get(c.milestone);
      return {
        ...c,
        unlocked: totalPoints >= c.milestone,
        claimed: Boolean(claimRow),
        bonusItemId: claimRow?.bonus_item_id ?? null,
        coinAwarded: claimRow?.coin_awarded ?? null,
      };
    }),
    streak: streakView,
    streakMilestones: STREAK_MILESTONES.map((m) => ({
      ...m,
      unlocked: streakView.currentStreak >= m.days,
      claimed: claimedStreakSet.has(m.days),
    })),
  };

  if (useCache && typeof ctx.redis.set === 'function') {
    void ctx.redis
      .set(cacheKey, JSON.stringify(payload), 'EX', DAILY_HUB_CACHE_TTL_SEC)
      .catch(() => undefined);
  }

  return payload;
}

export async function claimDailyQuest(
  ctx: AppContext,
  userId: string,
  idempotencyKey: string,
  questId: string,
) {
  const result = await gameplayAction(ctx, userId, idempotencyKey, `daily_quest:${questId}`, async (tx) => {
    const quest = DAILY_QUESTS.find((q) => q.id === questId);
    if (!quest) throw notFound('Không tìm thấy nhiệm vụ hàng ngày này.');

    const now = ctx.now();
    const { dayKey, startUtc, endUtc } = vietnamDayString(now);
    const progressMap = await computeQuestProgressMap(tx, userId, startUtc, endUtc);
    const currentProgress = progressMap[quest.id] ?? 0;
    if (currentProgress < quest.target) {
      throw badRequest(
        'quest_incomplete',
        `Bạn mới đạt ${currentProgress}/${quest.target}. Hãy hoàn thành nhiệm vụ trước khi nhận thưởng nhé!`,
      );
    }

    const inserted = await tx.query<{ quest_id: string }>(
      `INSERT INTO daily_quest_claims (user_id, day_key, quest_id, activity_points, coin_awarded, fame_awarded, claimed_at)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, day_key, quest_id) DO NOTHING
       RETURNING quest_id`,
      [userId, dayKey, quest.id, quest.points, quest.coin, quest.fame, now],
    );
    if (!inserted.rowCount) {
      throw conflict('already_claimed', 'Bạn đã nhận thưởng nhiệm vụ này hôm nay rồi.');
    }

    const coinLedger = await postLedger(tx, {
      userId,
      currency: 'coin',
      amount: quest.coin,
      reason: 'daily_quest',
      referenceId: `${dayKey}:${quest.id}`,
      idempotencyKey: `daily_quest:${userId}:${dayKey}:${quest.id}:coin`,
      metadata: { dayKey, questId: quest.id, points: quest.points },
    });

    let fameBalance = 0;
    if (quest.fame > 0) {
      fameBalance = (
        await postLedger(tx, {
          userId,
          currency: 'fame',
          amount: quest.fame,
          reason: 'daily_quest',
          referenceId: `${dayKey}:${quest.id}`,
          idempotencyKey: `daily_quest:${userId}:${dayKey}:${quest.id}:fame`,
          metadata: { dayKey, questId: quest.id },
        })
      ).balanceAfter;
    }

    const ptsRes = await tx.query<{ pts: number }>(
      `SELECT COALESCE(SUM(activity_points), 0)::int AS pts
         FROM daily_quest_claims
        WHERE user_id = $1 AND day_key = $2::date`,
      [userId, dayKey],
    );

    return {
      ok: true,
      dayKey,
      questId: quest.id,
      title: quest.title,
      pointsAdded: quest.points,
      totalPoints: ptsRes.rows[0]?.pts ?? quest.points,
      coinAwarded: quest.coin,
      fameAwarded: quest.fame,
      coinBalance: coinLedger.balanceAfter,
      fameBalance,
    };
  });
  await invalidateDailyHubCache(ctx, userId, result.dayKey);
  return result;
}

export async function claimDailyChest(
  ctx: AppContext,
  userId: string,
  idempotencyKey: string,
  milestone: ChestMilestone,
) {
  const result = await gameplayAction(ctx, userId, idempotencyKey, `daily_chest:${milestone}`, async (tx) => {
    const chest = DAILY_ACTIVITY_CHESTS.find((c) => c.milestone === milestone);
    if (!chest) throw notFound('Không tìm thấy mốc Rương Năng Động này.');

    const now = ctx.now();
    const { dayKey } = vietnamDayString(now);

    const ptsRes = await tx.query<{ pts: number }>(
      `SELECT COALESCE(SUM(activity_points), 0)::int AS pts
         FROM daily_quest_claims
        WHERE user_id = $1 AND day_key = $2::date`,
      [userId, dayKey],
    );
    const totalPoints = ptsRes.rows[0]?.pts ?? 0;
    if (totalPoints < chest.milestone) {
      throw badRequest(
        'insufficient_activity_points',
        `Cần ${chest.milestone} Điểm Năng Động để mở ${chest.name} (hiện có ${totalPoints} điểm).`,
      );
    }

    const exists = await tx.query<{ milestone: number }>(
      `SELECT milestone FROM daily_chest_claims WHERE user_id = $1 AND day_key = $2::date AND milestone = $3 FOR UPDATE`,
      [userId, dayKey, chest.milestone],
    );
    if (exists.rowCount) {
      throw conflict('already_claimed', `Bạn đã mở ${chest.name} hôm nay rồi.`);
    }

    let totalCoin = chest.coin;
    let bonusItemId: string | null = null;
    let bonusItemName: string | null = null;
    let duplicateFallbackCoin = 0;

    if (chest.rareDrop) {
      const roll = ctx.rng();
      if (roll < chest.rareDrop.chance) {
        const dropResult = await grantExclusiveItemOrFallback(
          tx,
          userId,
          chest.rareDrop.itemId,
          chest.rareDrop.duplicateFallbackCoin,
        );
        if (dropResult.grantedItemId) {
          bonusItemId = dropResult.grantedItemId;
          bonusItemName = chest.rareDrop.itemName;
        } else {
          duplicateFallbackCoin = dropResult.fallbackCoin;
          totalCoin += duplicateFallbackCoin;
        }
      }
    }

    await tx.query(
      `INSERT INTO daily_chest_claims (user_id, day_key, milestone, coin_awarded, fame_awarded, bonus_item_id, claimed_at)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)`,
      [userId, dayKey, chest.milestone, totalCoin, chest.fame, bonusItemId, now],
    );

    const coinLedger = await postLedger(tx, {
      userId,
      currency: 'coin',
      amount: totalCoin,
      reason: 'daily_chest',
      referenceId: `${dayKey}:chest_${chest.milestone}`,
      idempotencyKey: `daily_chest:${userId}:${dayKey}:${chest.milestone}:coin`,
      metadata: {
        dayKey,
        milestone: chest.milestone,
        bonusItemId,
        duplicateFallbackCoin,
      },
    });

    const fameLedger = await postLedger(tx, {
      userId,
      currency: 'fame',
      amount: chest.fame,
      reason: 'daily_chest',
      referenceId: `${dayKey}:chest_${chest.milestone}`,
      idempotencyKey: `daily_chest:${userId}:${dayKey}:${chest.milestone}:fame`,
      metadata: { dayKey, milestone: chest.milestone },
    });

    let streakIncremented = false;
    let graceShieldUsed = false;
    let newStreak = 0;

    if (chest.grantsStreakDay) {
      await tx.query(`INSERT INTO daily_streaks (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [
        userId,
      ]);
      const lockedRes = await tx.query<StreakRow>(
        `SELECT user_id,
                current_streak,
                best_streak,
                cycle_started_day::text AS cycle_started_day,
                last_qualified_day::text AS last_qualified_day,
                grace_shields,
                unlocked_titles
           FROM daily_streaks
          WHERE user_id = $1
            FOR UPDATE`,
        [userId],
      );
      const s = lockedRes.rows[0]!;
      if (s.last_qualified_day !== dayKey) {
        let nextStreak = 1;
        let nextCycleDay = dayKey;
        let nextShields = s.grace_shields;

        if (s.last_qualified_day) {
          const gap = daysBetweenDayKeys(s.last_qualified_day, dayKey);
          if (gap <= 0) {
            nextStreak = s.current_streak;
            nextCycleDay = s.cycle_started_day ?? dayKey;
          } else if (gap === 1) {
            nextStreak = s.current_streak + 1;
            nextCycleDay = s.cycle_started_day ?? dayKey;
            streakIncremented = true;
          } else if (gap === 2 && s.grace_shields > 0) {
            nextStreak = s.current_streak + 1;
            nextShields = s.grace_shields - 1;
            nextCycleDay = s.cycle_started_day ?? dayKey;
            graceShieldUsed = true;
            streakIncremented = true;
          } else {
            nextStreak = 1;
            nextCycleDay = dayKey;
            streakIncremented = true;
          }
        } else {
          nextStreak = 1;
          nextCycleDay = dayKey;
          streakIncremented = true;
        }

        const nextBest = Math.max(s.best_streak, nextStreak);
        await tx.query(
          `UPDATE daily_streaks
              SET current_streak = $2,
                  best_streak = $3,
                  cycle_started_day = $4::date,
                  last_qualified_day = $5::date,
                  grace_shields = $6,
                  updated_at = $7
            WHERE user_id = $1`,
          [userId, nextStreak, nextBest, nextCycleDay, dayKey, nextShields, now],
        );
        newStreak = nextStreak;
      } else {
        newStreak = s.current_streak;
      }
    }

    return {
      ok: true,
      dayKey,
      milestone: chest.milestone,
      chestName: chest.name,
      coinAwarded: totalCoin,
      fameAwarded: chest.fame,
      bonusItemId,
      bonusItemName,
      duplicateFallbackCoin,
      streakIncremented,
      graceShieldUsed,
      currentStreak: newStreak,
      coinBalance: coinLedger.balanceAfter,
      fameBalance: fameLedger.balanceAfter,
    };
  });
  await invalidateDailyHubCache(ctx, userId, result.dayKey);
  return result;
}

export async function claimStreakMilestone(
  ctx: AppContext,
  userId: string,
  idempotencyKey: string,
  streakDays: StreakTarget,
) {
  const result = await gameplayAction(
    ctx,
    userId,
    idempotencyKey,
    `daily_streak:${streakDays}`,
    async (tx) => {
      const milestone = STREAK_MILESTONES.find((m) => m.days === streakDays);
      if (!milestone) throw notFound('Không tìm thấy mốc thưởng chuỗi ngày này.');

      const now = ctx.now();
      const { dayKey } = vietnamDayString(now);

      await tx.query(`INSERT INTO daily_streaks (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [
        userId,
      ]);
      const lockedRes = await tx.query<StreakRow>(
        `SELECT user_id,
              current_streak,
              best_streak,
              cycle_started_day::text AS cycle_started_day,
              last_qualified_day::text AS last_qualified_day,
              grace_shields,
              unlocked_titles
         FROM daily_streaks
        WHERE user_id = $1
          FOR UPDATE`,
        [userId],
      );
      const s = lockedRes.rows[0]!;
      const projected = projectStreakView(s, dayKey);

      if (projected.currentStreak < milestone.days || !projected.cycleStartedDay) {
        throw badRequest(
          'streak_not_reached',
          `Cần chuỗi ${milestone.days} ngày sôi nổi liên tiếp (hiện tại: ${projected.currentStreak} ngày).`,
        );
      }

      const cycleDay = projected.cycleStartedDay;
      const already = await tx.query<{ streak_days: number }>(
        `SELECT streak_days FROM daily_streak_milestones
        WHERE user_id = $1 AND cycle_started_day = $2::date AND streak_days = $3`,
        [userId, cycleDay, milestone.days],
      );
      if (already.rowCount) {
        throw conflict('already_claimed', `Bạn đã nhận mốc ${milestone.label} trong chu kỳ này rồi.`);
      }

      let totalCoin = milestone.coin;
      let bonusItemId: string | null = null;
      let bonusItemName: string | null = null;
      let duplicateFallbackCoin = 0;

      if (milestone.rewardItemId) {
        const drop = await grantExclusiveItemOrFallback(
          tx,
          userId,
          milestone.rewardItemId,
          milestone.duplicateFallbackCoin ?? 400,
        );
        if (drop.grantedItemId) {
          bonusItemId = drop.grantedItemId;
          bonusItemName = milestone.rewardItemName ?? milestone.rewardItemId;
        } else {
          duplicateFallbackCoin = drop.fallbackCoin;
          totalCoin += duplicateFallbackCoin;
        }
      }

      let nextShields = s.grace_shields;
      if (milestone.grantGraceShield) {
        nextShields = Math.min(3, s.grace_shields + milestone.grantGraceShield);
      }

      const titles = parseUnlockedTitles(s.unlocked_titles);
      if (milestone.rewardTitle && !titles.includes(milestone.rewardTitle)) {
        titles.push(milestone.rewardTitle);
      }

      if (nextShields !== s.grace_shields || milestone.rewardTitle) {
        await tx.query(
          `UPDATE daily_streaks
            SET grace_shields = $2,
                unlocked_titles = $3::jsonb,
                updated_at = $4
          WHERE user_id = $1`,
          [userId, nextShields, JSON.stringify(titles), now],
        );
      }

      await tx.query(
        `INSERT INTO daily_streak_milestones
         (user_id, cycle_started_day, streak_days, coin_awarded, fame_awarded, bonus_item_id, reward_title, claimed_at)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8)`,
        [
          userId,
          cycleDay,
          milestone.days,
          totalCoin,
          milestone.fame,
          bonusItemId,
          milestone.rewardTitle ?? null,
          now,
        ],
      );

      const coinLedger = await postLedger(tx, {
        userId,
        currency: 'coin',
        amount: totalCoin,
        reason: 'daily_streak',
        referenceId: `${cycleDay}:streak_${milestone.days}`,
        idempotencyKey: `daily_streak:${userId}:${cycleDay}:${milestone.days}:coin`,
        metadata: {
          cycleStartedDay: cycleDay,
          streakDays: milestone.days,
          bonusItemId,
          duplicateFallbackCoin,
          rewardTitle: milestone.rewardTitle ?? null,
        },
      });

      const fameLedger = await postLedger(tx, {
        userId,
        currency: 'fame',
        amount: milestone.fame,
        reason: 'daily_streak',
        referenceId: `${cycleDay}:streak_${milestone.days}`,
        idempotencyKey: `daily_streak:${userId}:${cycleDay}:${milestone.days}:fame`,
        metadata: { cycleStartedDay: cycleDay, streakDays: milestone.days },
      });

      return {
        ok: true,
        streakDays: milestone.days,
        label: milestone.label,
        coinAwarded: totalCoin,
        fameAwarded: milestone.fame,
        bonusItemId,
        bonusItemName,
        duplicateFallbackCoin,
        graceShields: nextShields,
        rewardTitle: milestone.rewardTitle ?? null,
        unlockedTitles: titles,
        coinBalance: coinLedger.balanceAfter,
        fameBalance: fameLedger.balanceAfter,
      };
    },
  );
  await invalidateDailyHubCache(ctx, userId);
  return result;
}
