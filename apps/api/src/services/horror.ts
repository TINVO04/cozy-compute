import { randomInt } from 'node:crypto';
import {
  HORROR_ACTIVITY_DEFAULT_CONFIG,
  HORROR_CONFIG,
  HORROR_REWARD_ITEM_SEEDS,
  vietnamDayString,
  type HorrorCompleteSummary,
  type HorrorEndingKind,
  type HorrorLeaderboardEntry,
  type HorrorOpenLobbyInfo,
} from '@cozy/game-data';
import type { AppContext } from '../context.js';
import { withTx, type Queryable } from '../db.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { postLedger } from '../ledger.js';
import { metrics } from '../metrics.js';
import { raiseFlag } from './abuse.js';
import { invalidateDailyHubCache } from './daily.js';
import { recordSecurityEvent } from './security.js';

export interface HorrorActivityConfig {
  baseCoin: number;
  baseFame: number;
  speedBonusMaxCoin: number;
  noCatchBonusCoin: number;
  dailyFullCap: number;
  overCapMultiplier: number;
  minClearMs: number;
  maxDurationMs: number;
}

interface HorrorRunRow {
  id: string;
  user_id: string;
  seed: number;
  status: 'active' | 'completed' | 'abandoned' | 'flagged';
  started_at: Date;
  started_day: string | Date;
  completed_at: Date | null;
  clear_ms: number | null;
  caught_count: number;
  coin_awarded: number;
  fame_awarded: number;
  first_clear: boolean;
  party_size?: number;
  lobby_code?: string | null;
  coop_bonus_coin?: number;
}

async function loadHorrorConfig(q: Queryable): Promise<HorrorActivityConfig> {
  const r = await q.query<{ config: Partial<HorrorActivityConfig>; enabled: boolean }>(
    'SELECT config, enabled FROM activities WHERE slug = $1',
    [HORROR_CONFIG.rewards.activitySlug],
  );
  const row = r.rows[0];
  if (row && !row.enabled) {
    throw conflict('activity_disabled', 'Chế độ VietProDev Ca Đêm đang tạm bảo trì. Vui lòng thử lại sau.');
  }
  const c = row?.config ?? {};
  return {
    baseCoin: typeof c.baseCoin === 'number' ? c.baseCoin : HORROR_ACTIVITY_DEFAULT_CONFIG.baseCoin,
    baseFame: typeof c.baseFame === 'number' ? c.baseFame : HORROR_ACTIVITY_DEFAULT_CONFIG.baseFame,
    speedBonusMaxCoin:
      typeof c.speedBonusMaxCoin === 'number'
        ? c.speedBonusMaxCoin
        : HORROR_ACTIVITY_DEFAULT_CONFIG.speedBonusMaxCoin,
    noCatchBonusCoin:
      typeof c.noCatchBonusCoin === 'number'
        ? c.noCatchBonusCoin
        : HORROR_ACTIVITY_DEFAULT_CONFIG.noCatchBonusCoin,
    dailyFullCap:
      typeof c.dailyFullCap === 'number' ? c.dailyFullCap : HORROR_ACTIVITY_DEFAULT_CONFIG.dailyFullCap,
    overCapMultiplier:
      typeof c.overCapMultiplier === 'number'
        ? c.overCapMultiplier
        : HORROR_ACTIVITY_DEFAULT_CONFIG.overCapMultiplier,
    minClearMs: typeof c.minClearMs === 'number' ? c.minClearMs : HORROR_ACTIVITY_DEFAULT_CONFIG.minClearMs,
    maxDurationMs:
      typeof c.maxDurationMs === 'number' ? c.maxDurationMs : HORROR_ACTIVITY_DEFAULT_CONFIG.maxDurationMs,
  };
}

function normalizeDayKey(v: string | Date): string {
  if (typeof v === 'string') return v.slice(0, 10);
  // node-postgres parses Postgres `date` columns as local midnight (`new Date(y, m, d)`),
  // so calling `toISOString()` shifts positive-offset timezones (e.g. UTC+7) back by 1 day.
  const y = v.getFullYear();
  const m = String(v.getMonth() + 1).padStart(2, '0');
  const d = String(v.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const LOBBY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateLobbyCode(): string {
  let out = '';
  for (let i = 0; i < HORROR_CONFIG.coop.lobbyCodeLength; i++) {
    out += LOBBY_ALPHABET[randomInt(0, LOBBY_ALPHABET.length)]!;
  }
  return out;
}

function sanitizeLobbyCode(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length < 4 || clean.length > 8) return null;
  return clean;
}

export interface HorrorTicketResult {
  ticketIssued: boolean;
  expiresInSec: number;
  mode: 'solo' | 'coop';
  roomKey: string;
  lobbyCode: string | null;
  partyId: string | null;
}

/**
 * Issues a one-time 60s Redis entry ticket so the client can connect to a Solo or 1–4 Player Co-op HorrorRoom.
 * Supports:
 * - Solo (`mode: 'solo'`) -> private roomKey `solo:<userId>`
 * - Cozy Compute Party (`useParty: true`) -> shared roomKey `party:<partyId>` for all party members
 * - Co-op Create / Join by Code (`mode: 'coop'`, optional `lobbyCode`) -> shared roomKey `coop:<CODE>`
 */
export async function issueHorrorTicket(
  ctx: AppContext,
  userId: string,
  opts: { mode?: 'solo' | 'coop'; lobbyCode?: string; useParty?: boolean } = {},
): Promise<HorrorTicketResult> {
  await loadHorrorConfig(ctx.db);

  let mode: 'solo' | 'coop' =
    opts.mode === 'coop' || opts.useParty || Boolean(opts.lobbyCode) ? 'coop' : 'solo';
  let roomKey = `solo:${userId}`;
  let lobbyCode: string | null = null;
  let partyId: string | null = null;

  if (opts.useParty) {
    const membership = await ctx.db.query<{ party_id: string }>(
      'SELECT party_id FROM resident_party_members WHERE user_id = $1',
      [userId],
    );
    const pid = membership.rows[0]?.party_id;
    if (!pid) {
      throw badRequest('no_party', 'Bạn chưa tham gia Tổ đội nào. Hãy tạo phòng Co-op bằng mã phòng!');
    }
    mode = 'coop';
    partyId = pid;
    roomKey = `party:${pid}`;
    lobbyCode = pid.replace(/-/g, '').slice(0, 6).toUpperCase();
  } else if (mode === 'coop') {
    const requested = sanitizeLobbyCode(opts.lobbyCode);
    if (opts.lobbyCode && !requested) {
      throw badRequest('invalid_lobby_code', 'Mã phòng Co-op không hợp lệ (gồm 4–8 ký tự chữ hoặc số).');
    }
    lobbyCode = requested ?? generateLobbyCode();
    roomKey = `coop:${lobbyCode}`;
  }

  const ticketPayload = JSON.stringify({
    mode,
    roomKey,
    lobbyCode,
    partyId,
    issuedAt: ctx.now().toISOString(),
  });
  await ctx.redis.set(`horror:entry:${userId}`, ticketPayload, 'EX', 60);

  return {
    ticketIssued: true,
    expiresInSec: 60,
    mode,
    roomKey,
    lobbyCode,
    partyId,
  };
}

/** Lists open Co-op lobbies currently waiting in BRIEFING phase (1..3 players out of 4). */
export async function listOpenHorrorLobbies(ctx: AppContext): Promise<HorrorOpenLobbyInfo[]> {
  try {
    const rawMap = await ctx.redis.hgetall('horror:open_lobbies');
    if (!rawMap) return [];
    const nowMs = ctx.now().getTime();
    const out: HorrorOpenLobbyInfo[] = [];
    for (const [roomKey, raw] of Object.entries(rawMap)) {
      try {
        const parsed = JSON.parse(raw) as HorrorOpenLobbyInfo & { updatedAtMs?: number };
        const age = nowMs - (parsed.updatedAtMs ?? Date.parse(parsed.createdAt ?? ''));
        if (
          parsed.lobbyCode &&
          parsed.playerCount >= 1 &&
          parsed.playerCount < HORROR_CONFIG.coop.maxPlayers &&
          age < 15 * 60_000
        ) {
          out.push({
            lobbyCode: parsed.lobbyCode,
            roomKey,
            hostName: parsed.hostName || 'Đội trưởng',
            playerCount: parsed.playerCount,
            maxPlayers: HORROR_CONFIG.coop.maxPlayers,
            createdAt: parsed.createdAt || new Date(nowMs).toISOString(),
          });
        }
      } catch {
        /* ignore malformed entry */
      }
    }
    return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 12);
  } catch {
    return [];
  }
}

/**
 * Creates a server-authoritative horror run record with a fresh random seed.
 * Called ONLY by `HorrorRoom` via `/internal/horror/start`.
 */
export async function startHorrorRun(
  ctx: AppContext,
  userId: string,
  opts: { lobbyCode?: string | null; partySize?: number } = {},
): Promise<{ runId: string; seed: number; startedAt: string }> {
  const now = ctx.now();
  const { dayKey } = vietnamDayString(now);
  const seed = randomInt(1, 2_147_483_640);
  const partySize = Math.max(1, Math.min(HORROR_CONFIG.coop.maxPlayers, Math.floor(opts.partySize ?? 1)));

  return withTx(ctx.db, async (tx) => {
    await loadHorrorConfig(tx);
    await tx.query(
      `UPDATE horror_runs SET status = 'abandoned', completed_at = $2
        WHERE user_id = $1 AND status = 'active'`,
      [userId, now],
    );
    const res = await tx.query<{ id: string; started_at: Date }>(
      `INSERT INTO horror_runs (user_id, seed, status, started_at, started_day, party_size, lobby_code)
       VALUES ($1, $2, 'active', $3, $4::date, $5, $6)
       RETURNING id, started_at`,
      [userId, seed, now, dayKey, partySize, opts.lobbyCode ?? null],
    );
    const row = res.rows[0]!;
    metrics.inc('activity_started_total', { activity: HORROR_CONFIG.rewards.activitySlug });
    return {
      runId: row.id,
      seed,
      startedAt: row.started_at.toISOString(),
    };
  });
}

/** Marks an active horror run as abandoned (no rewards). Called ONLY internally by `HorrorRoom`. */
export async function abandonHorrorRun(
  ctx: AppContext,
  params: { runId: string; userId: string; reason?: string },
): Promise<{ ok: boolean }> {
  await ctx.db.query(
    `UPDATE horror_runs
        SET status = 'abandoned',
            completed_at = $3,
            metadata = metadata || $4::jsonb
      WHERE id = $1 AND user_id = $2 AND status = 'active'`,
    [params.runId, params.userId, ctx.now(), JSON.stringify({ abandonReason: params.reason ?? 'left' })],
  );
  return { ok: true };
}

/**
 * Completes a horror run and records authoritative rewards, first-clear exclusive item + title,
 * daily quest progress (`dq_interior_2`), and leaderboard placement.
 * Called ONLY by `HorrorRoom` via `/internal/horror/complete`.
 */
export async function completeHorrorRun(
  ctx: AppContext,
  params: {
    runId: string;
    userId: string;
    clearMs: number;
    caughtCount: number;
    partySize?: number;
    ending?: HorrorEndingKind;
    bypassMinClearCheck?: boolean;
  },
): Promise<HorrorCompleteSummary> {
  const now = ctx.now();
  const safeCaught = Math.max(0, Math.floor(params.caughtCount));
  const safePartySize = Math.max(
    1,
    Math.min(HORROR_CONFIG.coop.maxPlayers, Math.floor(params.partySize ?? 1)),
  );
  const ending: HorrorEndingKind =
    params.ending === 'demon_sealed' || params.ending === 'spirit_freed' ? params.ending : 'neighbor_rescue';
  const isTrueStoryEnding = ending === 'demon_sealed' || ending === 'spirit_freed';

  const summary = await withTx(ctx.db, async (tx) => {
    const cfg = await loadHorrorConfig(tx);
    const r = await tx.query<HorrorRunRow>(
      `SELECT *, to_char(started_day, 'YYYY-MM-DD') AS started_day FROM horror_runs WHERE id = $1 FOR UPDATE`,
      [params.runId],
    );
    const run = r.rows[0];
    if (!run || run.user_id !== params.userId) {
      throw notFound('Lượt chơi kinh dị không tồn tại.');
    }

    // Strict idempotency: a completed or flagged run never pays out twice!
    if (run.status === 'completed' || run.status === 'flagged') {
      return {
        runId: run.id,
        ending,
        clearMs: run.clear_ms ?? Math.max(0, Math.round(params.clearMs)),
        caughtCount: run.caught_count,
        partySize: run.party_size ?? safePartySize,
        coinAwarded: run.coin_awarded,
        fameAwarded: run.fame_awarded,
        speedBonusCoin: 0,
        noCatchBonusCoin: 0,
        coopBonusCoin: run.coop_bonus_coin ?? 0,
        sealBonusCoin: 0,
        overDailyCap: false,
        firstClearUnlocked: false,
        unlockedTitle: null,
        grantedItemId: null,
        grantedItemName: null,
        flaggedImpossibleSpeed: run.status === 'flagged',
        rankAllTime: null,
        rankWeekly: null,
      } satisfies HorrorCompleteSummary;
    }

    if (run.status !== 'active') {
      throw conflict('run_closed', 'Lượt chơi đã kết thúc hoặc bị hủy.');
    }

    const wallElapsedMs = Math.max(0, now.getTime() - new Date(run.started_at).getTime());
    // Server-authoritative clearMs: cannot exceed wall elapsed + small clock jitter, and cannot be negative.
    const measuredClearMs = Math.max(0, Math.min(Math.round(params.clearMs), wallElapsedMs + 2_000));

    // Anti-cheat: impossible speed check (Section 16.2)
    if (!params.bypassMinClearCheck && measuredClearMs < cfg.minClearMs) {
      await tx.query(
        `UPDATE horror_runs
            SET status = 'flagged',
                completed_at = $2,
                clear_ms = $3,
                caught_count = $4,
                coin_awarded = 0,
                fame_awarded = 0,
                metadata = metadata || $5::jsonb
          WHERE id = $1`,
        [
          run.id,
          now,
          measuredClearMs,
          safeCaught,
          JSON.stringify({ reason: 'impossible_speed', minClearMs: cfg.minClearMs }),
        ],
      );
      await raiseFlag(ctx.db, params.userId, 'impossible_speed', 'high', 55, {
        activity: HORROR_CONFIG.rewards.activitySlug,
        runId: run.id,
        clearMs: measuredClearMs,
        minClearMs: cfg.minClearMs,
      }).catch(() => undefined);
      await recordSecurityEvent(ctx, {
        source: 'api',
        category: 'anti_cheat',
        severity: 'high',
        action: 'horror_impossible_speed',
        userId: params.userId,
        routeOrRoom: 'horror',
        detail: { runId: run.id, clearMs: measuredClearMs, minClearMs: cfg.minClearMs },
      }).catch(() => undefined);

      return {
        runId: run.id,
        ending,
        clearMs: measuredClearMs,
        caughtCount: safeCaught,
        partySize: safePartySize,
        coinAwarded: 0,
        fameAwarded: 0,
        speedBonusCoin: 0,
        noCatchBonusCoin: 0,
        coopBonusCoin: 0,
        sealBonusCoin: 0,
        overDailyCap: false,
        firstClearUnlocked: false,
        unlockedTitle: null,
        grantedItemId: null,
        grantedItemName: null,
        flaggedImpossibleSpeed: true,
        rankAllTime: null,
        rankWeekly: null,
      } satisfies HorrorCompleteSummary;
    }

    // Count completed runs on the Vietnam calendar day when THIS run STARTED (Section 21 edge case!)
    const startDayKey = normalizeDayKey(run.started_day);
    const [todayCompletedRes, everCompletedRes] = await Promise.all([
      tx.query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM horror_runs
          WHERE user_id = $1 AND started_day = $2::date AND status = 'completed'`,
        [params.userId, startDayKey],
      ),
      tx.query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM horror_runs
          WHERE user_id = $1 AND status = 'completed'`,
        [params.userId],
      ),
    ]);

    const todayClears = todayCompletedRes.rows[0]?.n ?? 0;
    const isFirstEverClear = (everCompletedRes.rows[0]?.n ?? 0) === 0;
    const overDailyCap = todayClears >= cfg.dailyFullCap;
    const capMult = overDailyCap ? cfg.overCapMultiplier : 1;

    // Linear speed bonus: full bonus <= 8 min, 0 >= 25 min
    const fastMs = HORROR_CONFIG.rewards.speedFastMs;
    const slowMs = HORROR_CONFIG.rewards.speedSlowMs;
    const speedRatio =
      measuredClearMs <= fastMs
        ? 1
        : measuredClearMs >= slowMs
          ? 0
          : (slowMs - measuredClearMs) / Math.max(1, slowMs - fastMs);
    const rawSpeedBonus = Math.round(cfg.speedBonusMaxCoin * speedRatio);
    const rawNoCatchBonus = safeCaught === 0 ? cfg.noCatchBonusCoin : 0;
    const rawCoopBonus = safePartySize >= 2 ? HORROR_CONFIG.coop.coopEscapeBonusCoin : 0;
    const rawSealBonus = isTrueStoryEnding ? HORROR_CONFIG.rewards.sealEndingBonusCoin : 0;

    const speedBonusCoin = Math.round(rawSpeedBonus * capMult);
    const noCatchBonusCoin = Math.round(rawNoCatchBonus * capMult);
    const coopBonusCoin = Math.round(rawCoopBonus * capMult);
    const sealBonusCoin = Math.round(rawSealBonus * capMult);
    const baseCoinAward = Math.round(cfg.baseCoin * capMult);
    const coinAwarded = Math.max(
      1,
      baseCoinAward + speedBonusCoin + noCatchBonusCoin + coopBonusCoin + sealBonusCoin,
    );
    const fameAwarded = Math.max(1, Math.round(cfg.baseFame * capMult));

    await tx.query(
      `UPDATE horror_runs
          SET status = 'completed',
              completed_at = $2,
              clear_ms = $3,
              caught_count = $4,
              coin_awarded = $5,
              fame_awarded = $6,
              first_clear = $7,
              party_size = $8,
              coop_bonus_coin = $9,
              metadata = metadata || $10::jsonb
        WHERE id = $1`,
      [
        run.id,
        now,
        measuredClearMs,
        safeCaught,
        coinAwarded,
        fameAwarded,
        isFirstEverClear,
        safePartySize,
        coopBonusCoin,
        JSON.stringify({ ending, sealBonusCoin }),
      ],
    );

    // Record ledger entries with run-locked idempotency keys
    const coinLedger = await postLedger(tx, {
      userId: params.userId,
      currency: 'coin',
      amount: coinAwarded,
      reason: 'vietprodev_horror',
      referenceId: run.id,
      idempotencyKey: `horror:${run.id}:coin`,
      metadata: {
        clearMs: measuredClearMs,
        caughtCount: safeCaught,
        overDailyCap,
        firstClear: isFirstEverClear,
      },
    });
    await postLedger(tx, {
      userId: params.userId,
      currency: 'fame',
      amount: fameAwarded,
      reason: 'vietprodev_horror',
      referenceId: run.id,
      idempotencyKey: `horror:${run.id}:fame`,
      metadata: { clearMs: measuredClearMs, caughtCount: safeCaught, overDailyCap },
    });

    // Mirror completion into activity_runs so daily quest `dq_interior_2` counts VietProDev Ca Đêm!
    await tx.query(
      `INSERT INTO activity_runs (user_id, activity_slug, nonce, state, status, started_at, expires_at, completed_at, result, reward_ledger_id)
       VALUES ($1, $2, $3, $4::jsonb, 'completed', $5, $6, $7, $8::jsonb, $9)`,
      [
        params.userId,
        HORROR_CONFIG.rewards.activitySlug,
        `horror_${run.id}`,
        JSON.stringify({ horrorRunId: run.id, clearMs: measuredClearMs, caughtCount: safeCaught }),
        run.started_at,
        now,
        now,
        JSON.stringify({
          outcome: 'escaped',
          ending,
          clearMs: measuredClearMs,
          caughtCount: safeCaught,
          coin: coinAwarded,
          fame: fameAwarded,
        }),
        coinLedger.id,
      ],
    );

    // Grant first-clear exclusive item + title once per account!
    let unlockedTitle: string | null = null;
    let grantedItemId: string | null = null;
    let grantedItemName: string | null = null;

    if (isFirstEverClear) {
      const title = HORROR_CONFIG.rewards.firstClearTitle;
      unlockedTitle = title;
      await tx.query(
        `INSERT INTO daily_streaks (user_id, unlocked_titles)
         VALUES ($1, jsonb_build_array($2::text))
         ON CONFLICT (user_id) DO UPDATE
           SET unlocked_titles = CASE
             WHEN daily_streaks.unlocked_titles @> jsonb_build_array($2::text)
               THEN daily_streaks.unlocked_titles
             ELSE daily_streaks.unlocked_titles || jsonb_build_array($2::text)
           END,
           updated_at = now()`,
        [params.userId, title],
      );

      const itemId = HORROR_CONFIG.rewards.firstClearItemId;
      const defCheck = await tx.query<{ id: string; name: string }>(
        'SELECT id, name FROM item_definitions WHERE id = $1',
        [itemId],
      );
      if (defCheck.rowCount) {
        const owned = await tx.query<{ quantity: number }>(
          'SELECT quantity FROM inventory_items WHERE user_id = $1 AND item_id = $2 FOR UPDATE',
          [params.userId, itemId],
        );
        if ((owned.rows[0]?.quantity ?? 0) === 0) {
          await tx.query(
            `INSERT INTO inventory_items (user_id, item_id, quantity)
             VALUES ($1, $2, 1)
             ON CONFLICT (user_id, item_id) DO NOTHING`,
            [params.userId, itemId],
          );
          grantedItemId = itemId;
          grantedItemName =
            defCheck.rows[0]?.name ?? HORROR_REWARD_ITEM_SEEDS[0]?.name ?? 'Áo Ca Đêm & Thẻ VietProDev';
        }
      }
    }

    if (isTrueStoryEnding) {
      const sealTitle =
        ending === 'spirit_freed'
          ? HORROR_CONFIG.rewards.spiritFreedTitle
          : HORROR_CONFIG.rewards.sealEndingTitle;
      unlockedTitle = sealTitle;
      await tx.query(
        `INSERT INTO daily_streaks (user_id, unlocked_titles)
         VALUES ($1, jsonb_build_array($2::text))
         ON CONFLICT (user_id) DO UPDATE
           SET unlocked_titles = CASE
             WHEN daily_streaks.unlocked_titles @> jsonb_build_array($2::text)
               THEN daily_streaks.unlocked_titles
             ELSE daily_streaks.unlocked_titles || jsonb_build_array($2::text)
           END,
           updated_at = now()`,
        [params.userId, sealTitle],
      );
    }

    // Compute server-measured ranks (all-time & weekly best per player)
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const [allRankRes, weekRankRes] = await Promise.all([
      tx.query<{ rank: number }>(
        `WITH best AS (
           SELECT user_id, MIN(clear_ms) AS best_ms
             FROM horror_runs
            WHERE status = 'completed' AND clear_ms IS NOT NULL
            GROUP BY user_id
         ),
         ranked AS (
           SELECT user_id, ROW_NUMBER() OVER (ORDER BY best_ms ASC, user_id ASC)::int AS rank
             FROM best
         )
         SELECT rank FROM ranked WHERE user_id = $1`,
        [params.userId],
      ),
      tx.query<{ rank: number }>(
        `WITH best AS (
           SELECT user_id, MIN(clear_ms) AS best_ms
             FROM horror_runs
            WHERE status = 'completed' AND clear_ms IS NOT NULL AND completed_at >= $2
            GROUP BY user_id
         ),
         ranked AS (
           SELECT user_id, ROW_NUMBER() OVER (ORDER BY best_ms ASC, user_id ASC)::int AS rank
             FROM best
         )
         SELECT rank FROM ranked WHERE user_id = $1`,
        [params.userId, weekStart],
      ),
    ]);

    metrics.inc('activity_completed_total', { activity: HORROR_CONFIG.rewards.activitySlug });
    return {
      runId: run.id,
      ending,
      clearMs: measuredClearMs,
      caughtCount: safeCaught,
      partySize: safePartySize,
      coinAwarded,
      fameAwarded,
      speedBonusCoin,
      noCatchBonusCoin,
      coopBonusCoin,
      sealBonusCoin,
      overDailyCap,
      firstClearUnlocked: isFirstEverClear,
      unlockedTitle,
      grantedItemId,
      grantedItemName,
      flaggedImpossibleSpeed: false,
      rankAllTime: allRankRes.rows[0]?.rank ?? null,
      rankWeekly: weekRankRes.rows[0]?.rank ?? null,
    } satisfies HorrorCompleteSummary;
  });

  if (!summary.flaggedImpossibleSpeed) {
    await invalidateDailyHubCache(ctx, params.userId);
  }
  return summary;
}

/** Fetches the server-authoritative fastest escape leaderboard (weekly or all-time). */
export async function getHorrorLeaderboard(
  ctx: AppContext,
  opts: { period: 'all' | 'weekly'; userId?: string; limit?: number },
): Promise<{
  period: 'all' | 'weekly';
  entries: HorrorLeaderboardEntry[];
  myBest: {
    clearMs: number;
    caughtCount: number;
    totalClears: number;
    rank: number | null;
  } | null;
}> {
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20));
  const now = ctx.now();
  const since = opts.period === 'weekly' ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) : null;

  const rows = await ctx.db.query<{
    rank: number;
    user_id: string;
    display_name: string;
    clear_ms: number;
    caught_count: number;
    party_size: number;
    completed_at: Date;
  }>(
    `WITH ranked_runs AS (
       SELECT DISTINCT ON (r.user_id)
              r.user_id,
              p.display_name,
              r.clear_ms,
              r.caught_count,
              r.party_size,
              r.completed_at
         FROM horror_runs r
         JOIN profiles p ON p.user_id = r.user_id
        WHERE r.status = 'completed'
          AND r.clear_ms IS NOT NULL
          AND ($1::timestamptz IS NULL OR r.completed_at >= $1)
        ORDER BY r.user_id, r.clear_ms ASC, r.completed_at ASC
     )
     SELECT ROW_NUMBER() OVER (ORDER BY clear_ms ASC, completed_at ASC)::int AS rank,
            user_id, display_name, clear_ms, caught_count, party_size, completed_at
       FROM ranked_runs
      ORDER BY clear_ms ASC, completed_at ASC
      LIMIT $2`,
    [since, limit],
  );

  const entries: HorrorLeaderboardEntry[] = rows.rows.map((row) => ({
    rank: Number(row.rank),
    userId: row.user_id,
    displayName: row.display_name,
    clearMs: Number(row.clear_ms),
    caughtCount: Number(row.caught_count),
    partySize: Number(row.party_size ?? 1),
    completedAt: new Date(row.completed_at).toISOString(),
  }));

  let myBest: { clearMs: number; caughtCount: number; totalClears: number; rank: number | null } | null =
    null;

  if (opts.userId) {
    const meRes = await ctx.db.query<{
      best_ms: number | null;
      best_caught: number | null;
      total_clears: number;
    }>(
      `SELECT
         (SELECT clear_ms FROM horror_runs
           WHERE user_id = $1 AND status = 'completed' AND clear_ms IS NOT NULL
             AND ($2::timestamptz IS NULL OR completed_at >= $2)
           ORDER BY clear_ms ASC, completed_at ASC LIMIT 1) AS best_ms,
         (SELECT caught_count FROM horror_runs
           WHERE user_id = $1 AND status = 'completed' AND clear_ms IS NOT NULL
             AND ($2::timestamptz IS NULL OR completed_at >= $2)
           ORDER BY clear_ms ASC, completed_at ASC LIMIT 1) AS best_caught,
         (SELECT count(*)::int FROM horror_runs
           WHERE user_id = $1 AND status = 'completed') AS total_clears`,
      [opts.userId, since],
    );
    const m = meRes.rows[0];
    if (m && m.best_ms !== null) {
      const rankRow = entries.find((e) => e.userId === opts.userId);
      myBest = {
        clearMs: Number(m.best_ms),
        caughtCount: Number(m.best_caught ?? 0),
        totalClears: Number(m.total_clears),
        rank: rankRow?.rank ?? null,
      };
    }
  }

  return { period: opts.period, entries, myBest };
}
