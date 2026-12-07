import { createHash, randomInt, randomUUID } from 'node:crypto';
import net from 'node:net';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { invalidateUserSessionCache } from '../auth.js';
import type { AppContext } from '../context.js';
import {
  accountBlockedError,
  accountLocked,
  badRequest,
  ipBlockedError,
  otpLockedError,
  rateLimited,
} from '../errors.js';
import { metrics } from '../metrics.js';
import {
  isPrivateOrLoopbackIp,
  normalizeIp,
  sanitizeUserText,
  timingSafeStringEqual,
} from './text-sanitize.js';

// Shared Redis key namespaces (Master Plan #45 Section 3C)
export const SEC_KEYS = {
  blockIp: (ip: string) => `sec:block:ip:${ip}`,
  blockUser: (userId: string) => `sec:block:user:${userId}`,
  muteUser: (userId: string) => `sec:mute:user:${userId}`,
  blockIndexIps: 'sec:block:index:ips',
  blockIndexUsers: 'sec:block:index:users',
  muteIndexUsers: 'sec:mute:index:users',
  lockoutEmail: (emailHash: string) => `sec:lockout:email:${emailHash}`,
  lockoutIp: (ip: string) => `sec:lockout:ip:${ip}`,
  lockoutIndex: 'sec:lockout:index',
  loginFailsEmail: (emailHash: string) => `sec:loginfails:email:${emailHash}`,
  loginFailsIp: (ip: string) => `sec:loginfails:ip:${ip}`,
  strikesIp: (ip: string) => `sec:strikes:ip:${ip}`,
  strikesUser: (userId: string) => `sec:strikes:user:${userId}`,
  autoBansIp: (ip: string) => `sec:autobans:ip:${ip}`,
  otpAttempts: (emailHash: string) => `sec:otp:attempts:${emailHash}`,
  otpDailyIp: (ip: string, dayKey: string) => `sec:otp:daily:${dayKey}:${ip}`,
  rateLimit: (bucket: string, key: string) => `sec:rl:${bucket}:${key}`,
  statsMin: (epochMin: number) => `sec:stats:min:${epochMin}`,
  eventsRecent: 'sec:events:recent',
  channelBlock: 'sec:channel:block',
} as const;

export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';
export type SecurityBlockTargetType = 'ip' | 'user' | 'mute';
export type SecurityListTargetType = 'ip' | 'user' | 'lockout' | 'mute';

export interface SecurityBlockRecord {
  id: string;
  targetType: SecurityBlockTargetType;
  target: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
}

export interface SecurityEventInput {
  source: 'api' | 'realtime';
  category: string;
  severity: SecuritySeverity;
  action: string;
  ip?: string | null;
  userId?: string | null;
  routeOrRoom?: string | null;
  bucket?: string | null;
  detail?: Record<string, unknown>;
}

export interface SecurityEventRecord {
  id: string;
  source: 'api' | 'realtime';
  category: string;
  severity: SecuritySeverity;
  action: string;
  ip: string | null;
  userId: string | null;
  routeOrRoom: string | null;
  bucket: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface RateLimitRule {
  bucket: string;
  max: number;
  windowMs: number;
  message?: string;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetEpochSec: number;
  retryAfterSec: number;
  count: number;
}

// Atomic fixed-window counter with millisecond precision in Redis.
const RL_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  return { current, tonumber(ARGV[1]) }
end
local pttl = redis.call('PTTL', KEYS[1])
if pttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return { current, pttl }
`;

// Bounded local fallback if Redis blips temporarily.
const localRlFallback = new Map<string, { count: number; expiresAt: number }>();

function localRateLimit(fullKey: string, max: number, windowMs: number, nowMs: number): RateLimitDecision {
  if (localRlFallback.size > 10_000) {
    for (const [k, v] of localRlFallback) {
      if (v.expiresAt <= nowMs) localRlFallback.delete(k);
    }
    if (localRlFallback.size > 10_000) localRlFallback.clear();
  }
  const existing = localRlFallback.get(fullKey);
  if (!existing || existing.expiresAt <= nowMs) {
    const expiresAt = nowMs + windowMs;
    localRlFallback.set(fullKey, { count: 1, expiresAt });
    return {
      allowed: 1 <= max,
      limit: max,
      remaining: Math.max(0, max - 1),
      resetEpochSec: Math.ceil(expiresAt / 1000),
      retryAfterSec: Math.max(1, Math.ceil(windowMs / 1000)),
      count: 1,
    };
  }
  existing.count += 1;
  const ttlMs = Math.max(1000, existing.expiresAt - nowMs);
  return {
    allowed: existing.count <= max,
    limit: max,
    remaining: Math.max(0, max - existing.count),
    resetEpochSec: Math.ceil(existing.expiresAt / 1000),
    retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)),
    count: existing.count,
  };
}

export function clearLocalRateLimitFallback(): void {
  localRlFallback.clear();
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Resolves the trusted client IP for rate limiting, bans, and session forensics.
 * Never trusts spoofed headers from untrusted peers.
 */
export function resolveClientIp(req: FastifyRequest, config: AppContext['config']): string {
  const socketIp = normalizeIp(req.socket?.remoteAddress);
  if (config.TRUST_CLOUDFLARE_HEADERS && isPrivateOrLoopbackIp(socketIp)) {
    const cfHeader = req.headers['cf-connecting-ip'];
    const cfVal = Array.isArray(cfHeader) ? cfHeader[0] : cfHeader;
    if (typeof cfVal === 'string') {
      const candidate = normalizeIp(cfVal);
      if (net.isIP(candidate)) return candidate;
    }
  }
  return normalizeIp(req.ip || socketIp);
}

export function applyRateLimitHeaders(reply: FastifyReply, decision: RateLimitDecision): void {
  reply.header('x-ratelimit-limit', String(decision.limit));
  reply.header('x-ratelimit-remaining', String(decision.remaining));
  reply.header('x-ratelimit-reset', String(decision.resetEpochSec));
  if (!decision.allowed) {
    reply.header('retry-after', String(decision.retryAfterSec));
  }
}

export async function checkRateLimit(
  ctx: AppContext,
  rule: RateLimitRule,
  subjectKey: string,
  opts: { respectScale?: boolean } = {},
): Promise<RateLimitDecision> {
  const scale = opts.respectScale === false ? 1 : ctx.config.SECURITY_RATE_LIMIT_SCALE;
  const effectiveMax = Math.max(1, Math.round(rule.max * scale));
  const nowMs = Date.now();
  const fullKey = SEC_KEYS.rateLimit(rule.bucket, subjectKey);

  try {
    const res = (await ctx.redis.eval(RL_LUA, 1, fullKey, String(rule.windowMs))) as [number, number];
    const count = Number(res[0] ?? 1);
    const pttlMs = Math.max(1000, Number(res[1] ?? rule.windowMs));
    return {
      allowed: count <= effectiveMax,
      limit: effectiveMax,
      remaining: Math.max(0, effectiveMax - count),
      resetEpochSec: Math.ceil((nowMs + pttlMs) / 1000),
      retryAfterSec: Math.max(1, Math.ceil(pttlMs / 1000)),
      count,
    };
  } catch {
    return localRateLimit(fullKey, effectiveMax, rule.windowMs, nowMs);
  }
}

export async function enforceRateLimit(
  ctx: AppContext,
  reply: FastifyReply,
  rule: RateLimitRule,
  subjectKey: string,
  meta: { ip: string; userId?: string | null; route: string; respectScale?: boolean },
): Promise<RateLimitDecision> {
  const decision = await checkRateLimit(ctx, rule, subjectKey, { respectScale: meta.respectScale });
  applyRateLimitHeaders(reply, decision);
  if (!decision.allowed) {
    metrics.inc('rate_limit_hits_total', { bucket: rule.bucket });
    await recordRateLimitViolation(ctx, {
      ip: meta.ip,
      userId: meta.userId ?? null,
      bucket: rule.bucket,
      route: meta.route,
      retryAfterSec: decision.retryAfterSec,
      count: decision.count,
      limit: decision.limit,
    });
    throw rateLimited(decision.retryAfterSec, rule.bucket, rule.message);
  }
  return decision;
}

// ---------------------------------------------------------------- Telemetry & Stats

const STATS_TTL_SEC = 48 * 3600;

async function bumpMinuteStats(
  ctx: AppContext,
  increments: Record<string, number>,
  nowMs = Date.now(),
): Promise<void> {
  const epochMin = Math.floor(nowMs / 60_000);
  const key = SEC_KEYS.statsMin(epochMin);
  try {
    const pipe = ctx.redis.pipeline();
    for (const [field, by] of Object.entries(increments)) {
      if (by !== 0) pipe.hincrby(key, field, by);
    }
    pipe.expire(key, STATS_TTL_SEC);
    await pipe.exec();
  } catch {
    // Telemetry is best-effort and must not break gameplay.
  }
}

export async function recordSecurityEvent(
  ctx: AppContext,
  input: SecurityEventInput,
  opts: { persistDb?: boolean } = {},
): Promise<SecurityEventRecord> {
  const now = ctx.now();
  const normalizedCategory = input.category === 'anticheat' ? 'anti_cheat' : input.category;
  const event: SecurityEventRecord = {
    id: randomUUID(),
    source: input.source,
    category: normalizedCategory,
    severity: input.severity,
    action: input.action,
    ip: input.ip ? normalizeIp(input.ip) : null,
    userId: input.userId ?? null,
    routeOrRoom: input.routeOrRoom ?? null,
    bucket: input.bucket ?? null,
    detail: input.detail ?? {},
    createdAt: now.toISOString(),
  };

  try {
    const pipe = ctx.redis.pipeline();
    pipe.lpush(SEC_KEYS.eventsRecent, JSON.stringify(event));
    pipe.ltrim(SEC_KEYS.eventsRecent, 0, 499);
    await pipe.exec();
  } catch {
    // ignore redis telemetry failure
  }

  const statUpdates: Record<string, number> = {};
  if (normalizedCategory === 'rate_limit') statUpdates.rateLimitHits = 1;
  if (
    normalizedCategory === 'ws_flood' ||
    normalizedCategory === 'ws_spam' ||
    normalizedCategory === 'ws_drop' ||
    normalizedCategory === 'chat_spam' ||
    normalizedCategory === 'malformed_packet'
  ) {
    statUpdates.wsDrops = 1;
  }
  if (
    normalizedCategory === 'auth_failure' ||
    normalizedCategory === 'auth_lockout' ||
    normalizedCategory === 'otp_locked'
  ) {
    statUpdates.authFailures = 1;
  }
  if (normalizedCategory === 'anti_cheat') statUpdates.antiCheatAlerts = 1;
  if (input.bucket) statUpdates[`bucket:${input.bucket}`] = 1;
  if (event.ip) statUpdates[`ip:${event.ip}`] = 1;
  if (event.userId) statUpdates[`user:${event.userId}`] = 1;
  if (Object.keys(statUpdates).length > 0) {
    await bumpMinuteStats(ctx, statUpdates, now.getTime());
  }

  const shouldPersist =
    opts.persistDb ??
    (input.severity === 'high' ||
      input.severity === 'critical' ||
      normalizedCategory === 'block' ||
      normalizedCategory === 'auth_lockout' ||
      normalizedCategory === 'anti_cheat');

  if (shouldPersist) {
    try {
      await ctx.db.query(
        `INSERT INTO security_events (id, source, category, severity, action, ip, user_id, route_or_room, bucket, detail, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          event.id,
          event.source,
          event.category,
          event.severity,
          event.action,
          event.ip,
          event.userId,
          event.routeOrRoom,
          event.bucket,
          JSON.stringify(event.detail),
          now,
        ],
      );
    } catch {
      // ignore if user_id FK missing or transient DB error
    }
  }

  return event;
}

async function recordRateLimitViolation(
  ctx: AppContext,
  info: {
    ip: string;
    userId: string | null;
    bucket: string;
    route: string;
    retryAfterSec: number;
    count: number;
    limit: number;
  },
): Promise<void> {
  const isFirstExcess = info.count <= info.limit + 3 || info.count % 10 === 0;
  if (isFirstExcess) {
    await recordSecurityEvent(
      ctx,
      {
        source: 'api',
        category: 'rate_limit',
        severity: info.bucket.startsWith('auth.') ? 'medium' : 'low',
        action: 'rate_limited',
        ip: info.ip,
        userId: info.userId,
        routeOrRoom: info.route,
        bucket: info.bucket,
        detail: { count: info.count, limit: info.limit, retryAfterSec: info.retryAfterSec },
      },
      { persistDb: false },
    );
  } else {
    await bumpMinuteStats(ctx, {
      rateLimitHits: 1,
      [`bucket:${info.bucket}`]: 1,
      [`ip:${info.ip}`]: 1,
      ...(info.userId ? { [`user:${info.userId}`]: 1 } : {}),
    });
  }

  if (ctx.config.DISABLE_AUTO_BAN) return;

  // Progressive IP strike escalation -> temporary auto-ban (5m -> 15m -> 60m)
  try {
    const strikeKey = SEC_KEYS.strikesIp(info.ip);
    const strikes = await ctx.redis.incr(strikeKey);
    if (strikes === 1) await ctx.redis.expire(strikeKey, 300);
    if (strikes >= 20) {
      await ctx.redis.del(strikeKey);
      const prevBans = await ctx.redis.incr(SEC_KEYS.autoBansIp(info.ip));
      if (prevBans === 1) await ctx.redis.expire(SEC_KEYS.autoBansIp(info.ip), 86_400);
      const durationSec = prevBans >= 3 ? 3600 : prevBans === 2 ? 900 : 300;
      await createSecurityBlock(ctx, {
        targetType: 'ip',
        target: info.ip,
        durationSec,
        reason: `auto:rate_limit_flood (${info.bucket})`,
        createdBy: 'system',
      });
    }
  } catch {
    // ignore redis error
  }
}

// ---------------------------------------------------------------- Blocklist & Mute Engine

export async function getActiveIpBlock(
  ctx: AppContext,
  ip: string,
): Promise<(SecurityBlockRecord & { remainingSec: number }) | null> {
  const normalized = normalizeIp(ip);
  try {
    const raw = await ctx.redis.get(SEC_KEYS.blockIp(normalized));
    if (!raw) return null;
    const rec = JSON.parse(raw) as SecurityBlockRecord;
    const remainingMs = Date.parse(rec.expiresAt) - Date.now();
    if (remainingMs <= 0) {
      await ctx.redis.del(SEC_KEYS.blockIp(normalized));
      await ctx.redis.zrem(SEC_KEYS.blockIndexIps, normalized);
      return null;
    }
    return { ...rec, remainingSec: Math.max(1, Math.ceil(remainingMs / 1000)) };
  } catch {
    return null;
  }
}

export async function getActiveUserBlock(
  ctx: AppContext,
  userId: string,
): Promise<(SecurityBlockRecord & { remainingSec: number }) | null> {
  try {
    const raw = await ctx.redis.get(SEC_KEYS.blockUser(userId));
    if (!raw) return null;
    const rec = JSON.parse(raw) as SecurityBlockRecord;
    const remainingMs = Date.parse(rec.expiresAt) - Date.now();
    if (remainingMs <= 0) {
      await ctx.redis.del(SEC_KEYS.blockUser(userId));
      await ctx.redis.zrem(SEC_KEYS.blockIndexUsers, userId);
      return null;
    }
    return { ...rec, remainingSec: Math.max(1, Math.ceil(remainingMs / 1000)) };
  } catch {
    return null;
  }
}

export async function enforceIpNotBlocked(ctx: AppContext, reply: FastifyReply, ip: string): Promise<void> {
  const block = await getActiveIpBlock(ctx, ip);
  if (block) {
    reply.header('retry-after', String(block.remainingSec));
    throw ipBlockedError(block.remainingSec, block.reason);
  }
}

export async function enforceUserNotBlocked(
  ctx: AppContext,
  reply: FastifyReply,
  userId: string,
): Promise<void> {
  const block = await getActiveUserBlock(ctx, userId);
  if (block) {
    reply.header('retry-after', String(block.remainingSec));
    throw accountBlockedError(block.remainingSec, block.reason);
  }
}

export async function createSecurityBlock(
  ctx: AppContext,
  input: {
    targetType: SecurityBlockTargetType;
    target: string;
    durationSec: number;
    reason: string;
    createdBy: string;
    kickSessions?: boolean;
  },
): Promise<SecurityBlockRecord> {
  const durationSec = Math.max(60, Math.min(30 * 86_400, Math.floor(input.durationSec)));
  const target = input.targetType === 'ip' ? normalizeIp(input.target) : input.target.trim();
  if (input.targetType === 'ip' && !net.isIP(target)) {
    throw badRequest('invalid_ip', 'Địa chỉ IP không hợp lệ.');
  }

  const now = ctx.now();
  const expiresAtDate = new Date(now.getTime() + durationSec * 1000);
  const cleanReason = sanitizeUserText(input.reason || 'policy_violation', { maxLen: 200 });
  const record: SecurityBlockRecord = {
    id: randomUUID(),
    targetType: input.targetType,
    target,
    reason: cleanReason || 'policy_violation',
    createdBy: input.createdBy,
    createdAt: now.toISOString(),
    expiresAt: expiresAtDate.toISOString(),
  };

  const redisKey =
    input.targetType === 'ip'
      ? SEC_KEYS.blockIp(target)
      : input.targetType === 'user'
        ? SEC_KEYS.blockUser(target)
        : SEC_KEYS.muteUser(target);
  const indexKey =
    input.targetType === 'ip'
      ? SEC_KEYS.blockIndexIps
      : input.targetType === 'user'
        ? SEC_KEYS.blockIndexUsers
        : SEC_KEYS.muteIndexUsers;

  const pipe = ctx.redis.pipeline();
  pipe.set(redisKey, JSON.stringify(record), 'EX', durationSec);
  pipe.zadd(indexKey, expiresAtDate.getTime(), target);
  await pipe.exec();

  try {
    await ctx.db.query(
      `INSERT INTO security_blocks (id, target_type, target, reason, created_by, created_at, expires_at, revoked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NULL)
       ON CONFLICT (target_type, target) DO UPDATE
         SET id = EXCLUDED.id,
             reason = EXCLUDED.reason,
             created_by = EXCLUDED.created_by,
             created_at = EXCLUDED.created_at,
             expires_at = EXCLUDED.expires_at,
             revoked_at = NULL`,
      [record.id, record.targetType, record.target, record.reason, record.createdBy, now, expiresAtDate],
    );
  } catch {
    // Redis holds authoritative live block even if DB write fails transiently.
  }

  if (input.targetType === 'user' && input.kickSessions !== false) {
    await ctx.db.query('DELETE FROM sessions WHERE user_id = $1', [target]).catch(() => undefined);
    await invalidateUserSessionCache(ctx.redis, target);
    await ctx.redis
      .publish('player:kick', JSON.stringify({ userId: target, reason: 'account_blocked' }))
      .catch(() => undefined);
  }

  await ctx.redis
    .publish(
      SEC_KEYS.channelBlock,
      JSON.stringify({
        action: input.targetType === 'mute' ? 'mute' : 'block',
        targetType: input.targetType,
        target,
        reason: record.reason,
        expiresAt: record.expiresAt,
      }),
    )
    .catch(() => undefined);

  await recordSecurityEvent(
    ctx,
    {
      source: 'api',
      category: 'block',
      severity: input.targetType === 'mute' ? 'medium' : 'high',
      action: input.targetType === 'mute' ? 'mute_created' : `${input.targetType}_blocked`,
      ip: input.targetType === 'ip' ? target : null,
      userId: input.targetType === 'user' || input.targetType === 'mute' ? target : null,
      detail: { durationSec, reason: record.reason, createdBy: record.createdBy },
    },
    { persistDb: true },
  );

  return record;
}

export async function removeSecurityBlock(
  ctx: AppContext,
  targetType: SecurityListTargetType,
  rawTarget: string,
  actor = 'admin',
): Promise<boolean> {
  const target = targetType === 'ip' ? normalizeIp(rawTarget) : rawTarget.trim();

  if (targetType === 'lockout') {
    let removed = false;
    // Target may be "email:<hash>", "ip:<ip>", raw email, or raw IP.
    if (target.startsWith('email:')) {
      const hash = target.slice(6);
      const del = await ctx.redis.del(SEC_KEYS.lockoutEmail(hash), SEC_KEYS.loginFailsEmail(hash));
      await ctx.redis.zrem(SEC_KEYS.lockoutIndex, target);
      removed = del > 0;
    } else if (target.startsWith('ip:')) {
      const ip = normalizeIp(target.slice(3));
      const del = await ctx.redis.del(SEC_KEYS.lockoutIp(ip), SEC_KEYS.loginFailsIp(ip));
      await ctx.redis.zrem(SEC_KEYS.lockoutIndex, `ip:${ip}`);
      removed = del > 0;
    } else if (target.includes('@')) {
      const hash = sha256Hex(target.toLowerCase());
      const del = await ctx.redis.del(SEC_KEYS.lockoutEmail(hash), SEC_KEYS.loginFailsEmail(hash));
      await ctx.redis.zrem(SEC_KEYS.lockoutIndex, `email:${hash}`);
      removed = del > 0;
    } else {
      const ip = normalizeIp(target);
      const del = await ctx.redis.del(SEC_KEYS.lockoutIp(ip), SEC_KEYS.loginFailsIp(ip));
      await ctx.redis.zrem(SEC_KEYS.lockoutIndex, `ip:${ip}`);
      removed = del > 0;
    }
    if (removed) {
      await recordSecurityEvent(ctx, {
        source: 'api',
        category: 'block',
        severity: 'low',
        action: 'lockout_cleared',
        detail: { target, actor },
      });
    }
    return removed;
  }

  const redisKey =
    targetType === 'ip'
      ? SEC_KEYS.blockIp(target)
      : targetType === 'user'
        ? SEC_KEYS.blockUser(target)
        : SEC_KEYS.muteUser(target);
  const indexKey =
    targetType === 'ip'
      ? SEC_KEYS.blockIndexIps
      : targetType === 'user'
        ? SEC_KEYS.blockIndexUsers
        : SEC_KEYS.muteIndexUsers;

  const delCount = await ctx.redis.del(redisKey);
  await ctx.redis.zrem(indexKey, target);
  if (targetType === 'ip') {
    await ctx.redis.del(SEC_KEYS.strikesIp(target), SEC_KEYS.autoBansIp(target)).catch(() => undefined);
  } else if (targetType === 'user') {
    await ctx.redis.del(SEC_KEYS.strikesUser(target)).catch(() => undefined);
  }

  const dbRes = await ctx.db
    .query(
      `UPDATE security_blocks SET revoked_at = now()
        WHERE target_type = $1 AND target = $2 AND revoked_at IS NULL`,
      [targetType, target],
    )
    .catch(() => ({ rowCount: 0 }));

  const removed = delCount > 0 || (dbRes.rowCount ?? 0) > 0;

  await ctx.redis
    .publish(
      SEC_KEYS.channelBlock,
      JSON.stringify({
        action: targetType === 'mute' ? 'unmute' : 'unblock',
        targetType,
        target,
      }),
    )
    .catch(() => undefined);

  if (removed) {
    await recordSecurityEvent(
      ctx,
      {
        source: 'api',
        category: 'block',
        severity: 'low',
        action: targetType === 'mute' ? 'mute_removed' : `${targetType}_unblocked`,
        ip: targetType === 'ip' ? target : null,
        userId: targetType === 'user' || targetType === 'mute' ? target : null,
        detail: { actor },
      },
      { persistDb: true },
    );
  }

  return removed;
}

export async function hydrateActiveBlocksFromDb(ctx: AppContext): Promise<number> {
  try {
    const r = await ctx.db.query<{
      id: string;
      target_type: SecurityBlockTargetType;
      target: string;
      reason: string;
      created_by: string;
      created_at: Date;
      expires_at: Date;
    }>(
      `SELECT id, target_type, target, reason, created_by, created_at, expires_at
         FROM security_blocks
        WHERE revoked_at IS NULL AND expires_at > now()`,
    );
    if (!r.rows.length) return 0;
    const nowMs = Date.now();
    const pipe = ctx.redis.pipeline();
    for (const row of r.rows) {
      const ttlSec = Math.max(1, Math.ceil((row.expires_at.getTime() - nowMs) / 1000));
      const rec: SecurityBlockRecord = {
        id: row.id,
        targetType: row.target_type,
        target: row.target,
        reason: row.reason,
        createdBy: row.created_by,
        createdAt: row.created_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
      };
      const key =
        row.target_type === 'ip'
          ? SEC_KEYS.blockIp(row.target)
          : row.target_type === 'user'
            ? SEC_KEYS.blockUser(row.target)
            : SEC_KEYS.muteUser(row.target);
      const index =
        row.target_type === 'ip'
          ? SEC_KEYS.blockIndexIps
          : row.target_type === 'user'
            ? SEC_KEYS.blockIndexUsers
            : SEC_KEYS.muteIndexUsers;
      pipe.set(key, JSON.stringify(rec), 'EX', ttlSec);
      pipe.zadd(index, row.expires_at.getTime(), row.target);
    }
    await pipe.exec();
    return r.rows.length;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------- Auth Brute-Force Lockout

interface LockoutRecord {
  id: string;
  targetType: 'lockout';
  target: string; // "email:<hash>" or "ip:<ip>"
  label: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  attempts: number;
}

const EMAIL_LOCKOUT_THRESHOLD = 5;
const IP_LOCKOUT_THRESHOLD = 15;

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***@${domain}`;
}

export async function checkLoginLockout(
  ctx: AppContext,
  reply: FastifyReply,
  email: string,
  ip: string,
): Promise<void> {
  const emailHash = sha256Hex(email.toLowerCase());
  const normalizedIp = normalizeIp(ip);
  try {
    const [emailRaw, ipRaw] = await ctx.redis.mget(
      SEC_KEYS.lockoutEmail(emailHash),
      SEC_KEYS.lockoutIp(normalizedIp),
    );
    const nowMs = Date.now();
    for (const raw of [emailRaw, ipRaw]) {
      if (!raw) continue;
      const rec = JSON.parse(raw) as LockoutRecord;
      const remainingMs = Date.parse(rec.expiresAt) - nowMs;
      if (remainingMs > 0) {
        const retryAfterSec = Math.max(1, Math.ceil(remainingMs / 1000));
        reply.header('retry-after', String(retryAfterSec));
        throw accountLocked(retryAfterSec);
      }
    }
  } catch (err) {
    if (err instanceof Error && 'code' in err) throw err;
  }
}

export async function recordLoginFailure(
  ctx: AppContext,
  email: string,
  ip: string,
  route: string,
): Promise<{ locked: boolean; retryAfterSec?: number }> {
  const lowerEmail = email.toLowerCase();
  const emailHash = sha256Hex(lowerEmail);
  const normalizedIp = normalizeIp(ip);
  const now = ctx.now();

  try {
    const emailFails = await ctx.redis.incr(SEC_KEYS.loginFailsEmail(emailHash));
    if (emailFails === 1) await ctx.redis.expire(SEC_KEYS.loginFailsEmail(emailHash), 900);

    const ipFails = await ctx.redis.incr(SEC_KEYS.loginFailsIp(normalizedIp));
    if (ipFails === 1) await ctx.redis.expire(SEC_KEYS.loginFailsIp(normalizedIp), 900);

    let lockedSec: number | undefined;

    if (emailFails >= EMAIL_LOCKOUT_THRESHOLD) {
      const level = Math.floor((emailFails - EMAIL_LOCKOUT_THRESHOLD) / EMAIL_LOCKOUT_THRESHOLD);
      const durationSec = level >= 2 ? 3600 : level === 1 ? 900 : 300;
      const expiresAt = new Date(now.getTime() + durationSec * 1000);
      const member = `email:${emailHash}`;
      const rec: LockoutRecord = {
        id: randomUUID(),
        targetType: 'lockout',
        target: member,
        label: maskEmail(lowerEmail),
        reason: `Đăng nhập sai ${emailFails} lần liên tiếp`,
        createdBy: 'system',
        createdAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        attempts: emailFails,
      };
      await ctx.redis.set(SEC_KEYS.lockoutEmail(emailHash), JSON.stringify(rec), 'EX', durationSec);
      await ctx.redis.zadd(SEC_KEYS.lockoutIndex, expiresAt.getTime(), member);
      lockedSec = durationSec;
    }

    if (ipFails >= IP_LOCKOUT_THRESHOLD && !ctx.config.DISABLE_AUTO_BAN) {
      const durationSec = ipFails >= 30 ? 3600 : 900;
      const expiresAt = new Date(now.getTime() + durationSec * 1000);
      const member = `ip:${normalizedIp}`;
      const rec: LockoutRecord = {
        id: randomUUID(),
        targetType: 'lockout',
        target: member,
        label: normalizedIp,
        reason: `IP đăng nhập sai ${ipFails} lần`,
        createdBy: 'system',
        createdAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        attempts: ipFails,
      };
      await ctx.redis.set(SEC_KEYS.lockoutIp(normalizedIp), JSON.stringify(rec), 'EX', durationSec);
      await ctx.redis.zadd(SEC_KEYS.lockoutIndex, expiresAt.getTime(), member);
      lockedSec = Math.max(lockedSec ?? 0, durationSec);
    }

    await recordSecurityEvent(
      ctx,
      {
        source: 'api',
        category: lockedSec ? 'auth_lockout' : 'auth_failure',
        severity: lockedSec ? 'high' : 'low',
        action: lockedSec ? 'account_locked' : 'login_failed',
        ip: normalizedIp,
        routeOrRoom: route,
        bucket: 'auth.login',
        detail: { emailMasked: maskEmail(lowerEmail), emailFails, ipFails, lockedSec },
      },
      { persistDb: Boolean(lockedSec) },
    );

    return lockedSec ? { locked: true, retryAfterSec: lockedSec } : { locked: false };
  } catch {
    return { locked: false };
  }
}

export async function clearLoginFailures(ctx: AppContext, email: string, ip: string): Promise<void> {
  const emailHash = sha256Hex(email.toLowerCase());
  const normalizedIp = normalizeIp(ip);
  await ctx.redis
    .del(
      SEC_KEYS.loginFailsEmail(emailHash),
      SEC_KEYS.lockoutEmail(emailHash),
      SEC_KEYS.loginFailsIp(normalizedIp),
    )
    .catch(() => undefined);
  await ctx.redis.zrem(SEC_KEYS.lockoutIndex, `email:${emailHash}`).catch(() => undefined);
}

// ---------------------------------------------------------------- CSPRNG OTP & Attempt Caps

const MAX_OTP_ATTEMPTS = 5;

export function generateSecureOtp(): string {
  return String(randomInt(100_000, 1_000_000));
}

export async function storeOtpCode(
  ctx: AppContext,
  email: string,
  otpCode: string,
  ttlSec = 300,
): Promise<void> {
  const lower = email.toLowerCase();
  const emailHash = sha256Hex(lower);
  const hashedOtp = `sha256:${sha256Hex(otpCode)}`;
  await ctx.redis.set(`otp:register:${lower}`, hashedOtp, 'EX', ttlSec);
  await ctx.redis.del(SEC_KEYS.otpAttempts(emailHash));
}

export async function checkOtpDailyIpQuota(ctx: AppContext, ip: string): Promise<void> {
  const normalizedIp = normalizeIp(ip);
  const dayKey = ctx.now().toISOString().slice(0, 10);
  const key = SEC_KEYS.otpDailyIp(normalizedIp, dayKey);
  const limit = Math.max(1, Math.round(ctx.config.OTP_DAILY_IP_LIMIT * ctx.config.SECURITY_RATE_LIMIT_SCALE));
  const count = await ctx.redis.incr(key);
  if (count === 1) await ctx.redis.expire(key, 86_400);
  if (count > limit) {
    await recordSecurityEvent(ctx, {
      source: 'api',
      category: 'rate_limit',
      severity: 'medium',
      action: 'otp_daily_quota_exceeded',
      ip: normalizedIp,
      bucket: 'auth.otp',
      detail: { count, limit },
    });
    throw rateLimited(3600, 'auth.otp', 'Bạn đã gửi quá nhiều mã OTP hôm nay. Vui lòng thử lại sau.');
  }
}

export async function verifyAndConsumeOtp(
  ctx: AppContext,
  email: string,
  candidateOtp: string,
  ip: string,
): Promise<void> {
  const lower = email.toLowerCase();
  const emailHash = sha256Hex(lower);
  const otpKey = `otp:register:${lower}`;
  const attemptsKey = SEC_KEYS.otpAttempts(emailHash);

  const stored = await ctx.redis.get(otpKey);
  if (!stored) {
    throw badRequest('invalid_otp', 'Mã OTP không chính xác hoặc đã hết hạn.');
  }

  const expected = stored.startsWith('sha256:') ? stored.slice(7) : sha256Hex(stored);
  const given = sha256Hex(candidateOtp.trim());

  if (!timingSafeStringEqual(given, expected)) {
    const attempts = await ctx.redis.incr(attemptsKey);
    if (attempts === 1) await ctx.redis.expire(attemptsKey, 600);

    if (attempts >= MAX_OTP_ATTEMPTS) {
      await ctx.redis.del(otpKey, attemptsKey);
      await recordSecurityEvent(
        ctx,
        {
          source: 'api',
          category: 'otp_locked',
          severity: 'high',
          action: 'otp_invalidated',
          ip: normalizeIp(ip),
          bucket: 'auth.otp',
          detail: { emailMasked: maskEmail(lower), attempts },
        },
        { persistDb: true },
      );
      throw otpLockedError();
    }

    await recordSecurityEvent(ctx, {
      source: 'api',
      category: 'auth_failure',
      severity: 'low',
      action: 'otp_mismatch',
      ip: normalizeIp(ip),
      bucket: 'auth.otp',
      detail: { emailMasked: maskEmail(lower), attempts, remaining: MAX_OTP_ATTEMPTS - attempts },
    });
    throw badRequest('invalid_otp', 'Mã OTP không chính xác hoặc đã hết hạn.');
  }

  await ctx.redis.del(otpKey, attemptsKey);
}

// ---------------------------------------------------------------- Admin Security Telemetry Queries

export async function listActiveBlocks(
  ctx: AppContext,
  opts: { type?: 'all' | SecurityListTargetType; q?: string } = {},
) {
  const typeFilter = opts.type ?? 'all';
  const query = (opts.q ?? '').trim().toLowerCase();
  const nowMs = Date.now();

  const items: Array<{
    id: string;
    targetType: SecurityListTargetType;
    target: string;
    label: string;
    reason: string;
    createdBy: string;
    createdAt: string;
    expiresAt: string;
    remainingSec: number;
  }> = [];

  const readIndex = async (
    indexKey: string,
    keyFn: (member: string) => string,
    fallbackType: SecurityListTargetType,
  ) => {
    await ctx.redis.zremrangebyscore(indexKey, '-inf', nowMs).catch(() => undefined);
    const members = await ctx.redis.zrange(indexKey, 0, 200).catch(() => [] as string[]);
    if (!members.length) return;
    const keys = members.map(keyFn);
    const values = await ctx.redis.mget(...keys).catch(() => [] as (string | null)[]);
    const stale: string[] = [];
    for (let i = 0; i < members.length; i++) {
      const m = members[i]!;
      const raw = values[i];
      if (!raw) {
        stale.push(m);
        continue;
      }
      try {
        const rec = JSON.parse(raw) as SecurityBlockRecord & { label?: string };
        const remainingMs = Date.parse(rec.expiresAt) - nowMs;
        if (remainingMs <= 0) {
          stale.push(m);
          continue;
        }
        items.push({
          id: rec.id,
          targetType: (rec.targetType as SecurityListTargetType) ?? fallbackType,
          target: rec.target ?? m,
          label: rec.label ?? rec.target ?? m,
          reason: rec.reason ?? '',
          createdBy: rec.createdBy ?? 'system',
          createdAt: rec.createdAt,
          expiresAt: rec.expiresAt,
          remainingSec: Math.max(1, Math.ceil(remainingMs / 1000)),
        });
      } catch {
        stale.push(m);
      }
    }
    if (stale.length) await ctx.redis.zrem(indexKey, ...stale).catch(() => undefined);
  };

  if (typeFilter === 'all' || typeFilter === 'ip') {
    await readIndex(SEC_KEYS.blockIndexIps, (m) => SEC_KEYS.blockIp(m), 'ip');
  }
  if (typeFilter === 'all' || typeFilter === 'user') {
    await readIndex(SEC_KEYS.blockIndexUsers, (m) => SEC_KEYS.blockUser(m), 'user');
  }
  if (typeFilter === 'all' || typeFilter === 'mute') {
    await readIndex(SEC_KEYS.muteIndexUsers, (m) => SEC_KEYS.muteUser(m), 'mute');
  }
  if (typeFilter === 'all' || typeFilter === 'lockout') {
    await readIndex(
      SEC_KEYS.lockoutIndex,
      (m) => (m.startsWith('email:') ? SEC_KEYS.lockoutEmail(m.slice(6)) : SEC_KEYS.lockoutIp(m.slice(3))),
      'lockout',
    );
  }

  // Enrich user & mute targets with displayName
  const userIds = [
    ...new Set(items.filter((i) => i.targetType === 'user' || i.targetType === 'mute').map((i) => i.target)),
  ];
  if (userIds.length > 0) {
    const res = await ctx.db
      .query<{ user_id: string; display_name: string; email: string }>(
        `SELECT p.user_id, p.display_name, u.email
           FROM profiles p JOIN users u ON u.id = p.user_id
          WHERE p.user_id = ANY($1::uuid[])`,
        [userIds],
      )
      .catch(() => ({ rows: [] as { user_id: string; display_name: string; email: string }[] }));
    const byId = new Map(res.rows.map((r) => [r.user_id, `${r.display_name} (${r.email})`]));
    for (const item of items) {
      if (item.targetType === 'user' || item.targetType === 'mute') {
        item.label = byId.get(item.target) ?? item.target;
      }
    }
  }

  const filtered = query
    ? items.filter(
        (i) =>
          i.target.toLowerCase().includes(query) ||
          i.label.toLowerCase().includes(query) ||
          i.reason.toLowerCase().includes(query),
      )
    : items;

  filtered.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { items: filtered };
}

export async function listSecurityEvents(
  ctx: AppContext,
  opts: { category?: string; severity?: string; limit?: number } = {},
) {
  const limit = Math.max(1, Math.min(200, opts.limit ?? 100));
  const filterCategory = opts.category === 'anticheat' ? 'anti_cheat' : opts.category;
  const rawList = await ctx.redis.lrange(SEC_KEYS.eventsRecent, 0, 499).catch(() => [] as string[]);
  const seen = new Set<string>();
  const merged: SecurityEventRecord[] = [];

  for (const raw of rawList) {
    try {
      const ev = JSON.parse(raw) as SecurityEventRecord;
      const evCategory = ev.category === 'anticheat' ? 'anti_cheat' : ev.category;
      if (filterCategory && evCategory !== filterCategory) continue;
      if (opts.severity && ev.severity !== opts.severity) continue;
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      merged.push({ ...ev, category: evCategory });
      if (merged.length >= limit) break;
    } catch {
      // skip malformed item
    }
  }

  if (merged.length < limit) {
    const dbRes = await ctx.db
      .query<{
        id: string;
        source: 'api' | 'realtime';
        category: string;
        severity: SecuritySeverity;
        action: string;
        ip: string | null;
        user_id: string | null;
        route_or_room: string | null;
        bucket: string | null;
        detail: Record<string, unknown>;
        created_at: Date;
      }>(
        `SELECT id, source, category, severity, action, ip, user_id, route_or_room, bucket, detail, created_at
           FROM security_events
          WHERE ($1 = '' OR category = $1 OR ($1 = 'anti_cheat' AND category = 'anticheat'))
            AND ($2 = '' OR severity = $2)
          ORDER BY created_at DESC LIMIT $3`,
        [filterCategory ?? '', opts.severity ?? '', limit],
      )
      .catch(() => ({ rows: [] }));
    for (const row of dbRes.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push({
        id: row.id,
        source: row.source,
        category: row.category === 'anticheat' ? 'anti_cheat' : row.category,
        severity: row.severity,
        action: row.action,
        ip: row.ip,
        userId: row.user_id,
        routeOrRoom: row.route_or_room,
        bucket: row.bucket,
        detail: row.detail ?? {},
        createdAt: row.created_at.toISOString(),
      });
      if (merged.length >= limit) break;
    }
  }

  const userIds = [...new Set(merged.map((e) => e.userId).filter((u): u is string => Boolean(u)))];
  let nameMap = new Map<string, string>();
  if (userIds.length > 0) {
    const pRes = await ctx.db
      .query<{ user_id: string; display_name: string }>(
        `SELECT user_id, display_name FROM profiles WHERE user_id = ANY($1::uuid[])`,
        [userIds],
      )
      .catch(() => ({ rows: [] as { user_id: string; display_name: string }[] }));
    nameMap = new Map(pRes.rows.map((p) => [p.user_id, p.display_name]));
  }

  return {
    events: merged.slice(0, limit).map((e) => ({
      ...e,
      displayName: e.userId ? (nameMap.get(e.userId) ?? null) : null,
    })),
  };
}

export async function getSecurityOverview(ctx: AppContext, window: '15m' | '1h' | '24h' = '1h') {
  const minutes = window === '15m' ? 15 : window === '24h' ? 24 * 60 : 60;
  const nowMin = Math.floor(Date.now() / 60_000);

  let rateLimitHits = 0;
  let wsDrops = 0;
  let authFailures = 0;
  let antiCheatAlerts = 0;
  const bucketHits = new Map<string, number>();
  const ipHits = new Map<string, number>();
  const userHits = new Map<string, number>();

  // Sample minute hashes via Redis pipeline (max 1440 keys for 24h; fast in local Redis).
  try {
    const pipe = ctx.redis.pipeline();
    for (let i = 0; i < minutes; i++) {
      pipe.hgetall(SEC_KEYS.statsMin(nowMin - i));
    }
    const results = (await pipe.exec()) ?? [];
    for (const [, hash] of results) {
      if (!hash || typeof hash !== 'object') continue;
      for (const [k, rawVal] of Object.entries(hash as Record<string, string>)) {
        const val = Number.parseInt(rawVal, 10);
        if (!Number.isFinite(val) || val <= 0) continue;
        if (k === 'rateLimitHits') rateLimitHits += val;
        else if (k === 'wsDrops') wsDrops += val;
        else if (k === 'authFailures') authFailures += val;
        else if (k === 'antiCheatAlerts') antiCheatAlerts += val;
        else if (k.startsWith('bucket:')) {
          const b = k.slice(7);
          bucketHits.set(b, (bucketHits.get(b) ?? 0) + val);
        } else if (k.startsWith('ip:')) {
          const ip = k.slice(3);
          ipHits.set(ip, (ipHits.get(ip) ?? 0) + val);
        } else if (k.startsWith('user:')) {
          const u = k.slice(5);
          userHits.set(u, (userHits.get(u) ?? 0) + val);
        }
      }
    }
  } catch {
    // fallback to zeros on redis error
  }

  const [{ items: allBlocks }, flagsRes] = await Promise.all([
    listActiveBlocks(ctx, { type: 'all' }),
    ctx.db
      .query<{ n: number }>(`SELECT count(*)::int AS n FROM abuse_flags WHERE status = 'open'`)
      .catch(() => ({ rows: [{ n: 0 }] })),
  ]);

  const activeIpSet = new Set(allBlocks.filter((b) => b.targetType === 'ip').map((b) => b.target));
  const activeUserSet = new Set(allBlocks.filter((b) => b.targetType === 'user').map((b) => b.target));
  const activeLockouts = allBlocks.filter((b) => b.targetType === 'lockout').length;
  const activeMutes = allBlocks.filter((b) => b.targetType === 'mute').length;
  const openAbuseFlags = flagsRes.rows[0]?.n ?? 0;

  const buckets = [...bucketHits.entries()]
    .map(([bucket, hits]) => ({ bucket, hits }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 20);

  const topIps = [...ipHits.entries()]
    .map(([ip, hits]) => ({ ip, hits, blocked: activeIpSet.has(ip) }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 15);

  const topUserEntries = [...userHits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);

  let userMeta = new Map<string, { displayName: string; trustScore: number }>();
  if (topUserEntries.length > 0) {
    const uRes = await ctx.db
      .query<{ id: string; display_name: string; trust_score: number }>(
        `SELECT u.id, p.display_name, u.trust_score
           FROM users u JOIN profiles p ON p.user_id = u.id
          WHERE u.id = ANY($1::uuid[])`,
        [topUserEntries.map(([id]) => id)],
      )
      .catch(() => ({ rows: [] as { id: string; display_name: string; trust_score: number }[] }));
    userMeta = new Map(
      uRes.rows.map((r) => [r.id, { displayName: r.display_name, trustScore: r.trust_score }]),
    );
  }

  const topUsers = topUserEntries.map(([userId, hits]) => {
    const info = userMeta.get(userId);
    return {
      userId,
      displayName: info?.displayName ?? userId,
      hits,
      trustScore: info?.trustScore ?? 100,
      blocked: activeUserSet.has(userId),
    };
  });

  const totalDrops = rateLimitHits + wsDrops + authFailures;
  const status: 'normal' | 'elevated' | 'under_attack' =
    totalDrops >= 200 || activeIpSet.size >= 5 || activeLockouts >= 5
      ? 'under_attack'
      : totalDrops >= 25 || activeIpSet.size >= 1 || activeLockouts >= 1 || antiCheatAlerts >= 3
        ? 'elevated'
        : 'normal';

  return {
    window,
    status,
    totals: {
      rateLimitHits,
      wsDrops,
      authFailures,
      activeLockouts,
      activeIpBlocks: activeIpSet.size,
      activeUserBlocks: activeUserSet.size,
      activeMutes,
      antiCheatAlerts,
      openAbuseFlags,
    },
    buckets,
    topIps,
    topUsers,
    policy: {
      trustProxy: ctx.config.trustProxyRaw,
      trustCloudflareHeaders: ctx.config.TRUST_CLOUDFLARE_HEADERS,
      authRateLimitPerMin: ctx.config.AUTH_RATE_LIMIT_PER_MIN,
      rateLimitScale: ctx.config.SECURITY_RATE_LIMIT_SCALE,
      autoBanEnabled: !ctx.config.DISABLE_AUTO_BAN,
      argon2MaxConcurrency: ctx.config.ARGON2_MAX_CONCURRENCY,
      otpDailyIpLimit: ctx.config.OTP_DAILY_IP_LIMIT,
    },
  };
}
