import { Redis, type RedisOptions } from 'ioredis';

export function createRedis(url: string, password?: string): Redis {
  const opts: RedisOptions = {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: true,
    commandTimeout: 3000,
    connectTimeout: 5000,
    lazyConnect: false,
    retryStrategy: (times: number) => Math.min(times * 150, 2000),
    ...(password ? { password } : {}),
  };
  const client = new Redis(url, opts);
  client.on('error', (err) => {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[redis] connection error:', err.message);
    }
  });
  return client;
}

export type { Redis };

export const PRESENCE_KEY = 'presence:online';

export interface PresenceInfo {
  room: string;
  roomLabel: string;
  at: number;
}

export async function getPresence(redis: Redis, userIds: string[]): Promise<Map<string, PresenceInfo>> {
  const out = new Map<string, PresenceInfo>();
  if (!userIds.length) return out;
  const values = await redis.hmget(PRESENCE_KEY, ...userIds);
  const now = Date.now();
  const staleIds: string[] = [];
  userIds.forEach((id, i) => {
    const raw = values[i];
    if (!raw) return;
    try {
      const info = JSON.parse(raw) as PresenceInfo;
      if (now - info.at < 90_000) {
        out.set(id, info);
      } else {
        staleIds.push(id);
      }
    } catch {
      staleIds.push(id);
    }
  });
  if (staleIds.length) void redis.hdel(PRESENCE_KEY, ...staleIds);
  return out;
}
