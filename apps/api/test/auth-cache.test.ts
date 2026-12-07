import { describe, expect, it, vi } from 'vitest';
import { invalidateSessionToken, invalidateUserSessionCache, resolveSession } from '../src/auth.js';
import type { Db } from '../src/db.js';
import type { Redis } from '../src/redis.js';

function createMockRedis() {
  const store = new Map<string, string>();
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string) => {
      store.set(k, v);
      return 'OK';
    }),
    del: vi.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
  } as unknown as Redis & { store: Map<string, string> };
}

describe('Revoke-safe Redis session cache', () => {
  it('serves repeat authenticated requests from Redis without hitting PostgreSQL', async () => {
    const redis = createMockRedis();
    const query = vi.fn(async () => ({
      rows: [
        {
          session_id: 'sess-1',
          last_seen_at: new Date(),
          id: 'user-1',
          email: 'player@cozy.vn',
          role: 'player',
          status: 'active',
        },
      ],
    }));
    const db = { query } as unknown as Db;
    const token = 'cz_valid_token_for_cache_benchmark_123456';

    const first = await resolveSession(db, token, redis, { useCache: true });
    expect(first?.id).toBe('user-1');
    expect(query).toHaveBeenCalledTimes(1);

    // 50 subsequent authenticated calls must hit Redis only (0 additional DB queries)
    for (let i = 0; i < 50; i++) {
      const hit = await resolveSession(db, token, redis, { useCache: true });
      expect(hit?.id).toBe('user-1');
    }
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('invalidates cached session immediately on logout (0ms lag)', async () => {
    const redis = createMockRedis();
    let dbActive = true;
    const query = vi.fn(async () => ({
      rows: dbActive
        ? [
            {
              session_id: 'sess-2',
              last_seen_at: new Date(),
              id: 'user-2',
              email: 'logout@cozy.vn',
              role: 'player',
              status: 'active',
            },
          ]
        : [],
    }));
    const db = { query } as unknown as Db;
    const token = 'cz_logout_token_for_instant_revocation_999';

    expect((await resolveSession(db, token, redis, { useCache: true }))?.id).toBe('user-2');
    dbActive = false;
    await invalidateSessionToken(redis, token);

    expect(await resolveSession(db, token, redis, { useCache: true })).toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('invalidates ALL cached sessions of a user immediately on suspend/block (0ms lag)', async () => {
    const redis = createMockRedis();
    let suspended = false;
    const query = vi.fn(async () => ({
      rows: suspended
        ? []
        : [
            {
              session_id: 'sess-3',
              last_seen_at: new Date(),
              id: 'user-3',
              email: 'suspend@cozy.vn',
              role: 'player',
              status: 'active',
            },
          ],
    }));
    const db = { query } as unknown as Db;
    const tokenA = 'cz_device_a_token_for_user3_abcdefghijklm';
    const tokenB = 'cz_device_b_token_for_user3_nopqrstuvwxyz';

    expect((await resolveSession(db, tokenA, redis, { useCache: true }))?.id).toBe('user-3');
    expect((await resolveSession(db, tokenB, redis, { useCache: true }))?.id).toBe('user-3');
    expect(query).toHaveBeenCalledTimes(2);

    // Admin suspends user-3 -> deletes sessions in DB and sets per-user revoke watermark in Redis
    suspended = true;
    await invalidateUserSessionCache(redis, 'user-3');

    expect(await resolveSession(db, tokenA, redis, { useCache: true })).toBeNull();
    expect(await resolveSession(db, tokenB, redis, { useCache: true })).toBeNull();
  });
});
