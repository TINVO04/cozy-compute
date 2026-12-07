import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import type { Redis } from './redis.js';
import { AppError, forbidden, unauthorized } from './errors.js';

export interface AuthUser {
  id: string;
  email: string;
  role: 'player' | 'admin';
  status: 'active' | 'suspended';
  sessionId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
    clientIp?: string;
  }
}

// Argon2id with OWASP-recommended parameters (19 MiB, 2 iterations).
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

// Bounded concurrency semaphore so burst auth/farm-password requests cannot OOM the process.
let argonActive = 0;
let argonMaxConcurrency = 8;
const argonWaiters: Array<() => void> = [];

export function setArgon2MaxConcurrency(max: number): void {
  argonMaxConcurrency = Math.max(1, Math.min(64, Math.floor(max)));
}

async function withArgon2Slot<T>(fn: () => Promise<T>): Promise<T> {
  if (argonActive >= argonMaxConcurrency) {
    if (argonWaiters.length >= argonMaxConcurrency * 4) {
      throw new AppError(
        503,
        'server_busy',
        'Máy chủ xác thực đang bận, vui lòng thử lại sau giây lát.',
        { retryAfterSec: 2 },
        2,
      );
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = argonWaiters.indexOf(wake);
        if (idx >= 0) argonWaiters.splice(idx, 1);
        reject(
          new AppError(
            503,
            'server_busy',
            'Máy chủ xác thực đang bận, vui lòng thử lại sau giây lát.',
            { retryAfterSec: 2 },
            2,
          ),
        );
      }, 5000);
      const wake = () => {
        clearTimeout(timer);
        resolve();
      };
      argonWaiters.push(wake);
    });
  }
  argonActive++;
  try {
    return await fn();
  } finally {
    argonActive--;
    const next = argonWaiters.shift();
    if (next) next();
  }
}

export const hashPassword = (password: string) => withArgon2Slot(() => hash(password, ARGON));
export const verifyPassword = (hashed: string, password: string) =>
  withArgon2Slot(() => verify(hashed, password).catch(() => false));

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(
  db: Db,
  userId: string,
  ttlDays: number,
  meta: { ip?: string; userAgent?: string; maxSessions?: number },
) {
  const token = `cz_${randomBytes(32).toString('base64url')}`;
  await db.query(
    `INSERT INTO sessions (user_id, token_hash, ip, user_agent, expires_at) VALUES ($1, $2, $3, $4, now() + ($5 || ' days')::interval)`,
    [userId, hashToken(token), meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null, String(ttlDays)],
  );
  // Keep at most `maxSessions` active sessions per account to prevent session table bloat.
  const cap = meta.maxSessions ?? 10;
  await db
    .query(
      `DELETE FROM sessions
        WHERE user_id = $1
          AND id NOT IN (
            SELECT id FROM sessions
             WHERE user_id = $1 AND expires_at > now()
             ORDER BY created_at DESC
             LIMIT $2
          )`,
      [userId, cap],
    )
    .catch(() => undefined);
  return token;
}

const SESSION_CACHE_TTL_SEC = 15;
const USER_REVOKE_TTL_SEC = 30;
const sessCacheKey = (tokenHash: string) => `auth:sess:${tokenHash}`;
const userRevokeKey = (userId: string) => `auth:urev:${userId}`;

interface CachedSessionPayload extends AuthUser {
  cachedAt: number;
}

/** Immediately invalidates a single session token in the Redis auth cache (e.g., on logout). */
export async function invalidateSessionToken(
  redis: Redis | undefined,
  token: string | undefined,
): Promise<void> {
  if (!redis || !token || typeof redis.del !== 'function') return;
  await redis.del(sessCacheKey(hashToken(token))).catch(() => undefined);
}

/** Immediately invalidates ALL cached sessions for a user across all API instances (e.g., suspend/block/delete). */
export async function invalidateUserSessionCache(redis: Redis | undefined, userId: string): Promise<void> {
  if (!redis || !userId || typeof redis.set !== 'function') return;
  await redis
    .set(userRevokeKey(userId), String(Date.now()), 'EX', USER_REVOKE_TTL_SEC)
    .catch(() => undefined);
}

export async function resolveSession(
  db: Db,
  token: string | undefined,
  redis?: Redis,
  opts?: { useCache?: boolean },
): Promise<AuthUser | null> {
  if (!token || !token.startsWith('cz_') || token.length > 100) return null;
  const tokenHash = hashToken(token);
  const useCache = opts?.useCache ?? process.env.NODE_ENV !== 'test';

  // Fast path: revoke-safe short-TTL Redis session cache avoids hammering PostgreSQL on every API call.
  if (useCache && redis && typeof redis.get === 'function') {
    try {
      const raw = await redis.get(sessCacheKey(tokenHash));
      if (raw) {
        const parsed = JSON.parse(raw) as CachedSessionPayload;
        const revokedRaw = await redis.get(userRevokeKey(parsed.id));
        const revokedAt = revokedRaw ? Number(revokedRaw) : 0;
        if (revokedAt > 0 && revokedAt >= parsed.cachedAt) {
          void redis.del(sessCacheKey(tokenHash)).catch(() => undefined);
        } else {
          return {
            id: parsed.id,
            email: parsed.email,
            role: parsed.role,
            status: parsed.status,
            sessionId: parsed.sessionId,
          };
        }
      }
    } catch {
      // Fall back transparently to authoritative PostgreSQL lookup on transient Redis errors.
    }
  }

  // Read-only lookup first; throttle `last_seen_at` writes to at most once every 60s to prevent DB write amplification.
  const r = await db.query<{
    session_id: string;
    last_seen_at: Date;
    id: string;
    email: string;
    role: AuthUser['role'];
    status: AuthUser['status'];
  }>(
    `SELECT s.id AS session_id, s.last_seen_at, u.id, u.email, u.role, u.status
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const row = r.rows[0];
  if (!row) return null;
  const now = Date.now();
  if (now - row.last_seen_at.getTime() >= 60_000) {
    void db
      .query(
        `UPDATE sessions SET last_seen_at = now()
          WHERE id = $1 AND last_seen_at < now() - interval '60 seconds'`,
        [row.session_id],
      )
      .catch(() => undefined);
  }
  const user: AuthUser = {
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    sessionId: row.session_id,
  };
  if (useCache && redis && row.status === 'active' && typeof redis.set === 'function') {
    const payload: CachedSessionPayload = { ...user, cachedAt: now };
    void redis
      .set(sessCacheKey(tokenHash), JSON.stringify(payload), 'EX', SESSION_CACHE_TTL_SEC)
      .catch(() => undefined);
  }
  return user;
}

export function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7).trim();
  return undefined;
}

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw unauthorized();
  if (req.user.status === 'suspended')
    throw forbidden('This account is suspended. Contact support if you think this is a mistake.');
  return req.user;
}

export function requireAdmin(req: FastifyRequest): AuthUser {
  const user = requireUser(req);
  if (user.role !== 'admin') throw forbidden('Admin access required.');
  return user;
}

export function authHook(db: Db, redis?: Redis) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const user = await resolveSession(db, bearer(req), redis);
    if (user) req.user = user;
  };
}
