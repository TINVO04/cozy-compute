import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { ApiClient, SecurityEventPayload } from '../api.js';

export interface SecurityBlockRecord {
  id: string;
  targetType: 'ip' | 'user' | 'mute';
  target: string;
  reason: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
}

export interface BlockPubSubMessage {
  action: 'block' | 'unblock' | 'mute' | 'unmute';
  targetType: 'ip' | 'user' | 'mute';
  target: string;
  reason?: string;
  expiresAt?: string;
}

export const SEC_KEYS = {
  blockIp: (ip: string) => `sec:block:ip:${ip}`,
  blockUser: (userId: string) => `sec:block:user:${userId}`,
  muteUser: (userId: string) => `sec:mute:user:${userId}`,
  blockIndexIps: 'sec:block:index:ips',
  blockIndexUsers: 'sec:block:index:users',
  muteIndexUsers: 'sec:mute:index:users',
  strikesIp: (ip: string) => `sec:strikes:ip:${ip}`,
  strikesUser: (userId: string) => `sec:strikes:user:${userId}`,
  statsMin: (epochMin: number) => `sec:stats:min:${epochMin}`,
  eventsRecent: 'sec:events:recent',
  blockChannel: 'sec:channel:block',
} as const;

function parseBlockRecord(raw: string | null): SecurityBlockRecord | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SecurityBlockRecord>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.expiresAt) {
      const exp = Date.parse(parsed.expiresAt);
      if (Number.isFinite(exp) && exp <= Date.now()) return null;
    }
    return {
      id: typeof parsed.id === 'string' ? parsed.id : 'block',
      targetType: parsed.targetType === 'ip' || parsed.targetType === 'mute' ? parsed.targetType : 'user',
      target: typeof parsed.target === 'string' ? parsed.target : '',
      reason: typeof parsed.reason === 'string' ? parsed.reason : 'Blocked by security policy',
      createdBy: typeof parsed.createdBy === 'string' ? parsed.createdBy : 'system:realtime',
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      expiresAt:
        typeof parsed.expiresAt === 'string' ? parsed.expiresAt : new Date(Date.now() + 60_000).toISOString(),
    };
  } catch {
    // Non-JSON legacy sentinel value still counts as active block
    return {
      id: 'legacy',
      targetType: 'ip',
      target: '',
      reason: raw,
      createdBy: 'system',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
  }
}

export function remainingSeconds(record: SecurityBlockRecord | null): number {
  if (!record?.expiresAt) return 60;
  const ms = Date.parse(record.expiresAt) - Date.now();
  return Math.max(1, Math.ceil(ms / 1000));
}

export async function checkIpBlocked(
  redis: Redis | undefined,
  ip: string,
): Promise<SecurityBlockRecord | null> {
  if (!redis || typeof redis.get !== 'function' || !ip || ip === 'unknown') return null;
  try {
    return parseBlockRecord(await redis.get(SEC_KEYS.blockIp(ip)));
  } catch {
    return null;
  }
}

export async function checkUserBlocked(
  redis: Redis | undefined,
  userId: string,
): Promise<SecurityBlockRecord | null> {
  if (!redis || typeof redis.get !== 'function' || !userId) return null;
  try {
    return parseBlockRecord(await redis.get(SEC_KEYS.blockUser(userId)));
  } catch {
    return null;
  }
}

export async function checkUserMuted(
  redis: Redis | undefined,
  userId: string,
): Promise<SecurityBlockRecord | null> {
  if (!redis || typeof redis.get !== 'function' || !userId) return null;
  try {
    return parseBlockRecord(await redis.get(SEC_KEYS.muteUser(userId)));
  } catch {
    return null;
  }
}

export async function applyTempMute(
  redis: Redis | undefined,
  userId: string,
  durationSec: number,
  reason: string,
): Promise<SecurityBlockRecord> {
  const now = Date.now();
  const clamped = Math.max(10, Math.min(86_400, Math.round(durationSec)));
  const expiresAtMs = now + clamped * 1000;
  const record: SecurityBlockRecord = {
    id: randomUUID(),
    targetType: 'mute',
    target: userId,
    reason,
    createdBy: 'system:realtime',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
  if (redis && typeof redis.set === 'function') {
    try {
      await redis.set(SEC_KEYS.muteUser(userId), JSON.stringify(record), 'EX', clamped);
      if (typeof redis.zadd === 'function') await redis.zadd(SEC_KEYS.muteIndexUsers, expiresAtMs, userId);
      if (typeof redis.publish === 'function') {
        await redis.publish(
          SEC_KEYS.blockChannel,
          JSON.stringify({
            action: 'mute',
            targetType: 'mute',
            target: userId,
            reason,
            expiresAt: record.expiresAt,
          } satisfies BlockPubSubMessage),
        );
      }
    } catch {
      // Best-effort persistence
    }
  }
  return record;
}

export async function applyTempBlock(
  redis: Redis | undefined,
  targetType: 'ip' | 'user',
  target: string,
  durationSec: number,
  reason: string,
): Promise<SecurityBlockRecord> {
  const now = Date.now();
  const clamped = Math.max(30, Math.min(86_400, Math.round(durationSec)));
  const expiresAtMs = now + clamped * 1000;
  const record: SecurityBlockRecord = {
    id: randomUUID(),
    targetType,
    target,
    reason,
    createdBy: 'system:realtime',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
  if (redis && typeof redis.set === 'function') {
    try {
      const key = targetType === 'ip' ? SEC_KEYS.blockIp(target) : SEC_KEYS.blockUser(target);
      const indexKey = targetType === 'ip' ? SEC_KEYS.blockIndexIps : SEC_KEYS.blockIndexUsers;
      await redis.set(key, JSON.stringify(record), 'EX', clamped);
      if (typeof redis.zadd === 'function') await redis.zadd(indexKey, expiresAtMs, target);
      if (typeof redis.publish === 'function') {
        await redis.publish(
          SEC_KEYS.blockChannel,
          JSON.stringify({
            action: 'block',
            targetType,
            target,
            reason,
            expiresAt: record.expiresAt,
          } satisfies BlockPubSubMessage),
        );
      }
    } catch {
      // Best-effort persistence
    }
  }
  return record;
}

export async function recordStrikeAndMaybeBlock(
  redis: Redis | undefined,
  params: {
    targetType: 'ip' | 'user';
    target: string;
    reason: string;
    autoBlockThreshold: number;
    blockDurationSec: number;
    disableAutoBan: boolean;
  },
): Promise<{ strikes: number; blocked: boolean; block?: SecurityBlockRecord }> {
  if (!redis || typeof redis.incr !== 'function' || !params.target || params.target === 'unknown') {
    return { strikes: 1, blocked: false };
  }
  try {
    const key =
      params.targetType === 'ip' ? SEC_KEYS.strikesIp(params.target) : SEC_KEYS.strikesUser(params.target);
    const strikes = await redis.incr(key);
    if (strikes === 1 && typeof redis.expire === 'function') {
      await redis.expire(key, 900); // 15m rolling strike window
    }
    if (!params.disableAutoBan && strikes >= params.autoBlockThreshold) {
      const block = await applyTempBlock(
        redis,
        params.targetType,
        params.target,
        params.blockDurationSec,
        params.reason,
      );
      return { strikes, blocked: true, block };
    }
    return { strikes, blocked: false };
  } catch {
    return { strikes: 1, blocked: false };
  }
}

export async function recordSecurityStat(
  redis: Redis | undefined,
  fields: Record<string, number>,
): Promise<void> {
  if (!redis || typeof redis.hincrby !== 'function') return;
  try {
    const epochMin = Math.floor(Date.now() / 60_000);
    const key = SEC_KEYS.statsMin(epochMin);
    const tasks: Promise<unknown>[] = [];
    for (const [field, delta] of Object.entries(fields)) {
      if (delta !== 0) tasks.push(redis.hincrby(key, field, delta));
    }
    if (typeof redis.expire === 'function') {
      tasks.push(redis.expire(key, 48 * 3600));
    }
    await Promise.all(tasks);
  } catch {
    // Non-fatal telemetry
  }
}

export function reportRealtimeSecurityEvent(
  deps: { api?: ApiClient; redis?: Redis } | undefined,
  event: Omit<SecurityEventPayload, 'source'>,
): void {
  const payload: SecurityEventPayload = { source: 'realtime', ...event };

  const writeFallbackToRedis = () => {
    const redis = deps?.redis;
    if (!redis) return;
    const statsFields: Record<string, number> = { wsDrops: 1 };
    if (event.bucket) statsFields[`bucket:${event.bucket}`] = 1;
    if (event.category === 'anti_cheat') statsFields.antiCheatAlerts = 1;
    if (event.category === 'rate_limit' || event.category === 'ws_flood') statsFields.rateLimitHits = 1;
    void recordSecurityStat(redis, statsFields);

    if (typeof redis.lpush === 'function' && typeof redis.ltrim === 'function') {
      const entry = JSON.stringify({
        id: randomUUID(),
        ...payload,
        routeOrRoom: event.room ?? 'realtime',
        createdAt: new Date().toISOString(),
      });
      void redis
        .lpush(SEC_KEYS.eventsRecent, entry)
        .then(() => redis.ltrim(SEC_KEYS.eventsRecent, 0, 499))
        .catch(() => undefined);
    }
  };

  // Prefer API /internal/security/events as single canonical writer so events/stats are never double-counted.
  // Fall back to direct Redis persistence only when API is absent or unreachable.
  if (deps?.api && typeof deps.api.reportSecurityEvent === 'function') {
    void deps.api.reportSecurityEvent(payload).catch(() => writeFallbackToRedis());
    return;
  }

  writeFallbackToRedis();
}

export async function consumeEntryTicket(redis: Redis | undefined, key: string): Promise<string | null> {
  if (!redis) return null;
  if (typeof redis.getdel === 'function') {
    return redis.getdel(key);
  }
  if (typeof redis.get === 'function') {
    const val = await redis.get(key);
    if (val && typeof redis.del === 'function') {
      await redis.del(key);
    }
    return val;
  }
  return null;
}
