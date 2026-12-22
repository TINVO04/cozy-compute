import { fameTitle } from '@cozy/economy';
import {
  FISH,
  LPC_SHOP_ITEMS,
  SHADOW_TIER_IDS,
  gateOwnedLpc,
  lpcWeaponForLegacySword,
  lpcWeaponForSword,
  normalizedOutLpcLayers,
  sanitizeAppearance,
  sanitizeLpcOwned,
  SHADOW_TIER_CONFIG,
  DEFAULT_FISHING_BEHAVIOR_CONFIG,
  type Appearance,
  type FishingBehaviorConfig,
  type ShadowTierInfo,
  type ShadowTierOverride,
  type TensionTelemetryPayload,
} from '@cozy/game-data';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  bearer,
  createSession,
  hashPassword,
  invalidateSessionToken,
  requireUser,
  verifyPassword,
} from '../auth.js';
import type { AppContext } from '../context.js';
import { withTx } from '../db.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../errors.js';
import { getPresence } from '../redis.js';
import * as activities from '../services/activities.js';
import * as mythicFish from '../services/mythic-fish.js';
import * as ai from '../services/ai.js';
import * as events from '../services/events.js';
import { completeOnboardingStep, createPlayerRecords, playerSummary } from '../services/players.js';
import * as shop from '../services/shop.js';
import * as backpack from '../services/backpack.js';
import { caveTransaction } from '../services/cave.js';
import { getCachedRawSetting } from '../settings.js';
import {
  checkLoginLockout,
  checkOtpDailyIpQuota,
  clearLoginFailures,
  enforceRateLimit,
  generateSecureOtp,
  recordLoginFailure,
  resolveClientIp,
  storeOtpCode,
  verifyAndConsumeOtp,
} from '../services/security.js';
import { sanitizeUserText } from '../services/text-sanitize.js';

const idem = (headers: Record<string, unknown>) => {
  const v = headers['idempotency-key'];
  if (typeof v !== 'string' || v.length < 8 || v.length > 100)
    throw badRequest('idempotency_key_required', 'Missing Idempotency-Key header.');
  return v;
};

const optionalIdem = (headers: Record<string, unknown>) =>
  headers['idempotency-key'] ? idem(headers) : undefined;

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
});
const sendOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  mode: z.enum(['register', 'reverify']).default('register'),
});
const registration = credentials.extend({
  displayName: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[A-Za-z0-9_ .-]+$/, 'Use letters, numbers, spaces, dots, dashes or underscores.'),
  otp: z.string().trim().optional(),
});
const run = z.object({ runId: z.string().uuid(), nonce: z.string().min(10).max(64) });

export function playerRoutes(app: FastifyInstance, ctx: AppContext) {
  const otpPerMin = () =>
    ctx.config.AUTH_RATE_LIMIT_PER_MIN >= 100
      ? ctx.config.AUTH_RATE_LIMIT_PER_MIN
      : Math.min(5, ctx.config.AUTH_RATE_LIMIT_PER_MIN);

  app.get('/auth/config', async () => {
    return {
      emailVerificationRequired: ctx.config.REQUIRE_EMAIL_VERIFICATION,
    };
  });

  app.post('/auth/send-otp', async (req, reply) => {
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    await enforceRateLimit(ctx, reply, { bucket: 'auth.otp', max: otpPerMin(), windowMs: 60_000 }, ip, {
      ip,
      route: '/auth/send-otp',
    });
    await checkOtpDailyIpQuota(ctx, ip);

    const body = sendOtpSchema.parse(req.body);
    if (!ctx.config.REQUIRE_EMAIL_VERIFICATION) {
      return {
        ok: true,
        emailVerificationRequired: false,
        message: 'Xác thực email hiện đang tạm tắt — bạn có thể tạo tài khoản trực tiếp.',
      };
    }
    const taken = await ctx.db.query<{ id: string; email_verified: boolean }>(
      'SELECT id, coalesce(email_verified, true) AS email_verified FROM users WHERE lower(email) = $1',
      [body.email],
    );
    const existing = taken.rows[0];

    const cooldownKey = `otp:cooldown:${body.email}`;
    const inCooldown = await ctx.redis.get(cooldownKey);
    if (inCooldown) {
      const ttl = await ctx.redis.ttl(cooldownKey);
      const sec = ttl > 0 ? ttl : 60;
      reply.header('retry-after', String(sec));
      throw new AppError(
        429,
        'cooldown',
        `Vui lòng đợi ${sec} giây trước khi gửi lại mã OTP.`,
        { retryAfterSec: sec, bucket: 'auth.otp' },
        sec,
      );
    }

    // Anti-enumeration: never disclose whether an email is already registered or unverified.
    const shouldActuallySend =
      body.mode === 'register'
        ? !(existing && existing.email_verified)
        : Boolean(existing && !existing.email_verified);

    await ctx.redis.set(cooldownKey, '1', 'EX', 60);

    if (!shouldActuallySend) {
      return {
        ok: true,
        message: 'Nếu địa chỉ email hợp lệ, mã OTP đã được gửi đến hộp thư của bạn.',
      };
    }

    const otpCode = generateSecureOtp();
    await storeOtpCode(ctx, body.email, otpCode, 300);

    try {
      const sent = await ctx.mailer.sendOtpEmail(body.email, otpCode);
      if (!sent) throw new Error('Mailer returned false (SMTP unconfigured or failed)');
    } catch (err) {
      await ctx.redis.del(cooldownKey, `otp:${body.email}`).catch(() => undefined);
      ctx.log.error({ err, email: body.email }, 'Failed to deliver OTP email');
      throw new AppError(
        500,
        'email_delivery_failed',
        'Không thể gửi email OTP. Vui lòng kiểm tra lại địa chỉ email hoặc thử lại sau.',
      );
    }

    return {
      ok: true,
      message: 'Nếu địa chỉ email hợp lệ, mã OTP đã được gửi đến hộp thư của bạn.',
    };
  });

  app.post('/auth/reverify', async (req, reply) => {
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    await enforceRateLimit(ctx, reply, { bucket: 'auth.otp', max: otpPerMin(), windowMs: 60_000 }, ip, {
      ip,
      route: '/auth/reverify',
    });
    const reverifySchema = credentials.extend({
      otp: z.string().trim().length(6),
    });
    const body = reverifySchema.parse(req.body);
    await checkLoginLockout(ctx, reply, body.email, ip);

    const r = await ctx.db.query<{ id: string; password_hash: string; status: string }>(
      'SELECT id, password_hash, status FROM users WHERE lower(email) = $1',
      [body.email],
    );
    const u = r.rows[0];
    const ok = await verifyPassword(
      u?.password_hash ?? '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$ZmFrZWhhc2hmYWtlaGFzaA',
      body.password,
    );
    if (!u || !ok) {
      const fail = await recordLoginFailure(ctx, body.email, ip, '/auth/reverify');
      if (fail.locked && fail.retryAfterSec) {
        reply.header('retry-after', String(fail.retryAfterSec));
        throw new AppError(
          429,
          'account_locked',
          `Tài khoản tạm thời bị khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau ${fail.retryAfterSec} giây.`,
          { retryAfterSec: fail.retryAfterSec },
          fail.retryAfterSec,
        );
      }
      throw new AppError(401, 'invalid_credentials', 'Email hoặc mật khẩu không chính xác.');
    }
    if (u.status === 'suspended') throw new AppError(403, 'suspended', 'Tài khoản này đã bị tạm khóa.');

    await verifyAndConsumeOtp(ctx, body.email, body.otp, ip);
    await clearLoginFailures(ctx, body.email, ip);

    await ctx.db.query(
      'UPDATE users SET email_verified = true, email_verified_at = now(), last_login_at = now() WHERE id = $1',
      [u.id],
    );

    const token = await createSession(ctx.db, u.id, ctx.config.SESSION_TTL_DAYS, {
      ip,
      userAgent: req.headers['user-agent'],
      maxSessions: ctx.config.MAX_ACTIVE_SESSIONS_PER_USER,
    });
    return { token, user: await playerSummary(ctx.db, u.id) };
  });

  app.post('/auth/register', async (req, reply) => {
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    await enforceRateLimit(
      ctx,
      reply,
      { bucket: 'auth.register', max: ctx.config.AUTH_RATE_LIMIT_PER_MIN, windowMs: 60_000 },
      ip,
      { ip, route: '/auth/register' },
    );
    const body = registration.parse(req.body);

    if (ctx.config.REQUIRE_EMAIL_VERIFICATION) {
      if (!body.otp) {
        throw badRequest('otp_required', 'Vui lòng nhập mã OTP đã nhận qua email.');
      }
      await verifyAndConsumeOtp(ctx, body.email, body.otp, ip);
    }

    const passwordHash = await hashPassword(body.password);
    const role = ctx.config.adminEmails.has(body.email) ? 'admin' : 'player';
    const userId = await withTx(ctx.db, async (tx) => {
      const taken = await tx.query<{ email_taken: boolean; name_taken: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = $1) AS email_taken,
                EXISTS (SELECT 1 FROM profiles WHERE lower(display_name) = lower($2)) AS name_taken`,
        [body.email, body.displayName],
      );
      if (taken.rows[0]?.email_taken)
        throw conflict('email_taken', 'An account with this email already exists. Try signing in.');
      if (taken.rows[0]?.name_taken) throw conflict('name_taken', 'That name is taken. Try adding a twist.');
      const u = await tx.query<{ id: string }>(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
        [body.email, passwordHash, role],
      );
      const id = u.rows[0]!.id;
      await createPlayerRecords(tx, id, body.displayName);
      return id;
    });
    const token = await createSession(ctx.db, userId, ctx.config.SESSION_TTL_DAYS, {
      ip,
      userAgent: req.headers['user-agent'],
      maxSessions: ctx.config.MAX_ACTIVE_SESSIONS_PER_USER,
    });
    return { token, user: await playerSummary(ctx.db, userId) };
  });

  app.post('/auth/login', async (req, reply) => {
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    await enforceRateLimit(
      ctx,
      reply,
      { bucket: 'auth.login', max: ctx.config.AUTH_RATE_LIMIT_PER_MIN, windowMs: 60_000 },
      ip,
      { ip, route: '/auth/login' },
    );
    const body = credentials.parse(req.body);
    await checkLoginLockout(ctx, reply, body.email, ip);

    const r = await ctx.db.query<{
      id: string;
      password_hash: string;
      status: string;
      email_verified: boolean;
    }>(
      'SELECT id, password_hash, status, coalesce(email_verified, true) AS email_verified FROM users WHERE lower(email) = $1',
      [body.email],
    );
    const u = r.rows[0];
    // Always verify to keep timing similar for unknown emails.
    const ok = await verifyPassword(
      u?.password_hash ?? '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$ZmFrZWhhc2hmYWtlaGFzaA',
      body.password,
    );
    if (!u || !ok) {
      const fail = await recordLoginFailure(ctx, body.email, ip, '/auth/login');
      if (fail.locked && fail.retryAfterSec) {
        reply.header('retry-after', String(fail.retryAfterSec));
        throw new AppError(
          429,
          'account_locked',
          `Tài khoản tạm thời bị khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau ${fail.retryAfterSec} giây.`,
          { retryAfterSec: fail.retryAfterSec },
          fail.retryAfterSec,
        );
      }
      throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect.');
    }
    if (u.status === 'suspended') throw new AppError(403, 'suspended', 'This account is suspended.');
    await clearLoginFailures(ctx, body.email, ip);
    if (ctx.config.REQUIRE_EMAIL_VERIFICATION && !u.email_verified) {
      const otpCode = generateSecureOtp();
      const cooldownKey = `otp:cooldown:${body.email}`;
      const inCooldown = await ctx.redis.get(cooldownKey);
      if (!inCooldown) {
        await storeOtpCode(ctx, body.email, otpCode, 300);
        await ctx.redis.set(cooldownKey, '1', 'EX', 60);
        try {
          await ctx.mailer.sendOtpEmail(body.email, otpCode);
        } catch (err) {
          ctx.log.warn({ err, email: body.email }, 'Auto OTP send failed on unverified login');
        }
      }
      throw new AppError(
        403,
        'email_not_verified',
        'Tài khoản chưa được xác thực email hoặc đã bị quản trị viên yêu cầu xác thực lại.',
        { email: body.email, otpSent: !inCooldown },
      );
    }
    await ctx.db.query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
    const token = await createSession(ctx.db, u.id, ctx.config.SESSION_TTL_DAYS, {
      ip,
      userAgent: req.headers['user-agent'],
      maxSessions: ctx.config.MAX_ACTIVE_SESSIONS_PER_USER,
    });
    return { token, user: await playerSummary(ctx.db, u.id) };
  });

  app.post('/auth/logout', async (req) => {
    if (req.user) {
      await ctx.db.query('DELETE FROM sessions WHERE id = $1', [req.user.sessionId]);
      await invalidateSessionToken(ctx.redis, bearer(req));
    }
    return { ok: true };
  });

  app.get('/me', async (req) => {
    const user = requireUser(req);
    return playerSummary(ctx.db, user.id);
  });

  app.post('/player/send-verification-otp', async (req, reply) => {
    const user = requireUser(req);
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    await checkOtpDailyIpQuota(ctx, ip);
    const cooldownKey = `otp:cooldown:${user.email}`;
    const inCooldown = await ctx.redis.get(cooldownKey);
    if (inCooldown) {
      const ttl = await ctx.redis.ttl(cooldownKey);
      const sec = ttl > 0 ? ttl : 60;
      reply.header('retry-after', String(sec));
      throw new AppError(
        429,
        'cooldown',
        `Vui lòng đợi ${sec} giây trước khi gửi lại mã OTP.`,
        { retryAfterSec: sec, bucket: 'auth.otp' },
        sec,
      );
    }
    const otpCode = generateSecureOtp();
    await storeOtpCode(ctx, user.email, otpCode, 300);
    await ctx.redis.set(cooldownKey, '1', 'EX', 60);
    try {
      const sent = await ctx.mailer.sendOtpEmail(user.email, otpCode);
      if (!sent) throw new Error('Mailer returned false (SMTP unconfigured or failed)');
    } catch (err) {
      ctx.log.error({ err, email: user.email }, 'Failed to deliver verification OTP email');
      throw new AppError(500, 'email_delivery_failed', 'Không thể gửi email OTP. Vui lòng thử lại sau.');
    }
    return { ok: true, message: 'Mã OTP đã được gửi đến email của bạn.' };
  });

  app.post('/player/verify-email', async (req) => {
    const user = requireUser(req);
    const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
    const body = z.object({ otp: z.string().trim().length(6) }).parse(req.body);
    await verifyAndConsumeOtp(ctx, user.email, body.otp, ip);
    await ctx.db.query('UPDATE users SET email_verified = true, email_verified_at = now() WHERE id = $1', [
      user.id,
    ]);
    return { ok: true, user: await playerSummary(ctx.db, user.id) };
  });

  app.get('/me/ledger', async (req) => {
    const user = requireUser(req);
    const q = z
      .object({
        currency: z.enum(['coin', 'fame', 'ai_credit']).optional(),
        before: z.coerce.number().int().optional(),
      })
      .parse(req.query);
    const r = await ctx.db.query<{
      id: number;
      currency: string;
      amount: number;
      balance_after: number;
      reason_type: string;
      created_at: Date;
      metadata: unknown;
    }>(
      `SELECT id, currency, amount, balance_after, reason_type, created_at, metadata FROM ledger_entries
        WHERE user_id = $1 AND ($2::text IS NULL OR currency = $2) AND ($3::bigint IS NULL OR id < $3)
        ORDER BY id DESC LIMIT 50`,
      [user.id, q.currency ?? null, q.before ?? null],
    );
    return r.rows.map((e) => ({ ...e, created_at: e.created_at.toISOString() }));
  });

  app.put('/me/profile', async (req) => {
    const user = requireUser(req);
    const body = z
      .object({ appearance: z.unknown(), statusText: z.string().trim().max(60).default('') })
      .parse(req.body);
    const raw = sanitizeAppearance(body.appearance);
    // Task 73 — legacy/unknown lpc layer ids normalize to safe fallbacks (usually null);
    // surface what dropped so stuck-art regressions are diagnosable from the logs.
    const normalizedLpcLayers = normalizedOutLpcLayers(body.appearance);
    if (normalizedLpcLayers.length > 0) {
      ctx.log.warn(
        { userId: user.id, dropped: normalizedLpcLayers },
        'sanitize: legacy/unknown appearance layers normalized',
      );
    }
    const cleanStatus = sanitizeUserText(body.statusText, { maxLen: 60 });
    await withTx(ctx.db, async (tx) => {
      // Ownership lives on the profile and is only ever written by the purchase endpoint, so a
      // client cannot equip a paid cosmetic it has not bought.
      const current = await tx.query<{ appearance: Appearance | null }>(
        'SELECT appearance FROM profiles WHERE user_id = $1 FOR UPDATE',
        [user.id],
      );
      const owned = sanitizeLpcOwned(current.rows[0]?.appearance?.lpcOwned);
      // Task 60/63 — one item owns the main hand. The shop sword rides the pack sheets (equipping
      // it clears `lpc.weapon`/`lpc.tool`, and `resolvedAppearance` injects the mapped id back
      // into every read). A profile write therefore means: an echo of that mapped id is a no-op
      // (the inventory item stays authoritative), while any other LPC weapon (or an explicit
      // clear) unequips the shop sword — last write wins, and the three sources can never be
      // worn at once. A held field tool hides the weapon entirely: writing a `tool` drops both.
      const equippedSword = await tx.query<{ item_id: string | null }>(
        `SELECT i.item_id FROM inventory_items i
          WHERE i.user_id = $1 AND i.equipped_slot = 'sword' LIMIT 1`,
        [user.id],
      );
      const swordId = equippedSword.rows[0]?.item_id ?? null;
      const mapped = lpcWeaponForSword(swordId);
      // Task 73 supplement — a profile write may carry BOTH the legacy top-level
      // `appearance.sword` and `lpc.weapon`. The legacy field is the older source of truth, so
      // it normalizes `lpc.weapon` to its mapped pack id (or clears it when no current sword
      // matches) BEFORE the reconciliation below — the two fields can never disagree in the
      // stored profile or the realtime relay payload.
      const legacySword = (body.appearance as { sword?: unknown } | undefined)?.sword;
      if (typeof legacySword === 'string' && legacySword.trim() && raw.lpc) {
        raw.lpc.weapon = lpcWeaponForLegacySword(legacySword);
      }
      const lpcWeapon = raw.lpc?.weapon ?? null;
      if (swordId) {
        if (mapped && lpcWeapon === mapped) {
          if (raw.lpc) {
            raw.lpc.weapon = null;
            // A shop sword and a packed tool are mutually exclusive too (Task 63): the echo
            // means the sword write was the last one, so any tool is a stale legacy leftover.
            raw.lpc.tool = null;
          }
        } else if (lpcWeapon) {
          // A DIFFERENT packed weapon is an explicit main-hand swap, so the shop sword drops.
          await tx.query(
            "UPDATE inventory_items SET equipped_slot = NULL WHERE user_id = $1 AND equipped_slot = 'sword'",
            [user.id],
          );
        }
        // Task 73 P0 — a null/absent `lpc.weapon` is NOT an unarm intent: the wardrobe panel's
        // draft is captured when the panel opens, so a save after equipping a sword from another
        // tab used to ship `weapon: null` and silently unequipped it. Unequipping is the job of
        // `POST /inventory/equip {itemId: null}` (the "Tháo" button), never of a profile write.
      }
      // Task 63 — a tool write (or the tool writing alongside a weapon) hides the weapon: one
      // main hand, and the tool always wins for as long as the profile holds it.
      if (raw.lpc?.tool && raw.lpc.weapon) raw.lpc.weapon = null;
      const appearance: Appearance = {
        ...raw,
        lpc: raw.lpc ? gateOwnedLpc(raw.lpc, owned) : raw.lpc,
        lpcOwned: owned,
      };
      await tx.query(
        'UPDATE profiles SET appearance = $2, status_text = $3, updated_at = now() WHERE user_id = $1',
        [user.id, JSON.stringify(appearance), cleanStatus],
      );
      await completeOnboardingStep(tx, user.id, 'avatar');
    });
    const summary = await playerSummary(ctx.db, user.id);
    await ctx.redis.publish(
      'player:appearance',
      JSON.stringify({ userId: user.id, appearance: summary!.appearance, statusText: cleanStatus }),
    );
    return summary;
  });

  app.post('/me/grant-all-wardrobe', async (req) => {
    const user = requireUser(req);
    if (ctx.config.NODE_ENV === 'production') {
      throw forbidden('Wardrobe test grants are disabled outside development.');
    }

    const grantedLpcIds = LPC_SHOP_ITEMS.map((item) => item.id);
    let grantedClothingCount = 0;
    await withTx(ctx.db, async (tx) => {
      const current = await tx.query<{ appearance: unknown }>(
        'SELECT appearance FROM profiles WHERE user_id = $1 FOR UPDATE',
        [user.id],
      );
      const appearance = sanitizeAppearance(current.rows[0]?.appearance);
      await tx.query('UPDATE profiles SET appearance = $2, updated_at = now() WHERE user_id = $1', [
        user.id,
        JSON.stringify({ ...appearance, lpcOwned: grantedLpcIds }),
      ]);
      const clothing = await tx.query(
        `INSERT INTO inventory_items (user_id, item_id, quantity)
         SELECT $1, id, 1 FROM item_definitions WHERE type IN ('clothing', 'rod', 'sword')
         ON CONFLICT (user_id, item_id)
         DO UPDATE SET quantity = GREATEST(inventory_items.quantity, EXCLUDED.quantity)`,
        [user.id],
      );
      grantedClothingCount = clothing.rowCount ?? 0;
    });

    const summary = await playerSummary(ctx.db, user.id);
    await ctx.redis.publish(
      'player:appearance',
      JSON.stringify({ userId: user.id, appearance: summary?.appearance }),
    );
    return {
      ...summary,
      grantedLpcCount: grantedLpcIds.length,
      grantedClothingCount,
    };
  });

  app.post('/lpc/purchase', async (req) => {
    const user = requireUser(req);
    const body = z.object({ itemId: z.string().min(1).max(120) }).parse(req.body);
    await shop.purchaseLpc(ctx, user.id, body.itemId, idem(req.headers as Record<string, unknown>));
    return playerSummary(ctx.db, user.id);
  });

  // ---------------------------------------------------------------- activities
  app.get('/activities', async (req) => activities.activitySummary(ctx, requireUser(req).id));
  app.post('/activities/fishing/start', async (req) => {
    const body = z
      .object({ castPowerRatio: z.number().min(0).max(1).optional() })
      .optional()
      .parse(req.body ?? {});
    return activities.startFishing(ctx, requireUser(req).id, body);
  });
  app.post('/activities/fishing/mythic-hook', async (req) =>
    activities.startMythicFishHook(ctx, requireUser(req).id),
  );
  app.post('/activities/fishing/mythic-release', async (req) => {
    const user = requireUser(req);
    const body = z
      .object({
        eventId: z.string().uuid(),
        reason: z.enum(['line_snapped', 'escaped', 'timeout']).default('line_snapped'),
      })
      .parse(req.body);
    const pRes = await ctx.db.query<{ display_name: string }>(
      `SELECT display_name FROM profiles WHERE user_id = $1`,
      [user.id],
    );
    const updated = await mythicFish.releaseMythicFishOnFail({
      ctx,
      eventId: body.eventId,
      userId: user.id,
      userName: pRes.rows[0]?.display_name ?? 'Cần Thủ',
      reason: body.reason,
    });
    return { ok: true, active: updated };
  });
  app.get('/activities/fishing/mythic-event', async () => mythicFish.getActiveMythicFish(ctx));
  app.post('/activities/fishing/complete', async (req) => {
    const b = run
      .extend({
        tensionTelemetry: z
          .object({
            holdIntervals: z
              .array(z.object({ startMs: z.number().min(0), endMs: z.number().min(0) }))
              .max(300),
            durationMs: z.number().min(0).max(60000),
          })
          .optional(),
      })
      .parse(req.body);
    return activities.completeFishing(
      ctx,
      requireUser(req).id,
      b.runId,
      b.nonce,
      b.tensionTelemetry as TensionTelemetryPayload | undefined,
    );
  });
  app.get('/activities/fishing/journal', async (req) => activities.getFishJournal(ctx, requireUser(req).id));
  app.get('/activities/fishing/species', async () => {
    const rawSizes = await getCachedRawSetting(ctx.db, 'fish_sizes', 30_000, ctx.config.NODE_ENV === 'test');
    const overrides = (typeof rawSizes === 'string' ? JSON.parse(rawSizes) : rawSizes) as
      Record<string, { minSizeCm: number; maxSizeCm: number }> | undefined;
    return FISH.map((f) => {
      const o = overrides?.[f.id];
      return {
        ...f,
        minSizeCm: o?.minSizeCm ?? f.minSizeCm,
        maxSizeCm: o?.maxSizeCm ?? f.maxSizeCm,
      };
    });
  });
  app.get('/activities/fishing/shadow-tiers', async () => {
    const raw = await getCachedRawSetting(
      ctx.db,
      'fish_shadow_tiers',
      30_000,
      ctx.config.NODE_ENV === 'test',
    );
    const overrides = (typeof raw === 'string' ? JSON.parse(raw) : raw) as
      Record<string, ShadowTierOverride> | undefined;
    const result: Record<number, ShadowTierInfo> = {};
    for (const tier of SHADOW_TIER_IDS) {
      const base = SHADOW_TIER_CONFIG[tier];
      const o = overrides?.[String(tier)] ?? overrides?.[tier];
      result[tier] = {
        ...base,
        lengthPx: o?.lengthPx ?? base.lengthPx,
        widthPx: o?.widthPx ?? base.widthPx,
        swimSpeed: o?.swimSpeed ?? base.swimSpeed,
        wiggleSpeed: o?.wiggleSpeed ?? base.wiggleSpeed,
        hasCrown: o?.hasCrown ?? base.hasCrown,
        hasGlow: o?.hasGlow ?? base.hasGlow,
        hasDivineHalo: o?.hasDivineHalo ?? base.hasDivineHalo,
        hasEternalRings: o?.hasEternalRings ?? base.hasEternalRings,
      };
    }
    return result;
  });
  app.get('/activities/fishing/species-shadows', async () => {
    const raw = await getCachedRawSetting(
      ctx.db,
      'fish_species_shadows',
      30_000,
      ctx.config.NODE_ENV === 'test',
    );
    const overrides = (typeof raw === 'string' ? JSON.parse(raw) : raw) as
      Record<string, ShadowTierOverride> | undefined;
    return overrides ?? {};
  });
  app.get('/activities/fishing/behavior', async () => {
    const raw = await getCachedRawSetting(
      ctx.db,
      'fishing_behavior_config',
      30_000,
      ctx.config.NODE_ENV === 'test',
    );
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const isOverridden = Boolean(parsed && typeof parsed === 'object');
    const config: FishingBehaviorConfig = {
      ...DEFAULT_FISHING_BEHAVIOR_CONFIG,
      ...(isOverridden ? (parsed as Partial<FishingBehaviorConfig>) : {}),
    };
    return config;
  });

  // ---------------------------------------------------------------- backpack
  app.get('/backpack/fish', async (req) => backpack.getBackpackFish(ctx.db, requireUser(req).id));
  app.post('/backpack/fish/:id/hold', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return backpack.holdFish(ctx, requireUser(req).id, id);
  });
  app.post('/backpack/fish/unhold', async (req) => backpack.unholdFish(ctx, requireUser(req).id));
  app.post('/backpack/fish/:id/sell', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return backpack.sellFish(ctx, requireUser(req).id, id);
  });
  app.post('/backpack/fish/sell-all', async (req) => backpack.sellAllFish(ctx, requireUser(req).id));
  app.post('/activities/delivery/start', async (req) => activities.startDelivery(ctx, requireUser(req).id));
  app.post('/activities/delivery/complete', async (req) => {
    const b = run.parse(req.body);
    return activities.completeDelivery(ctx, requireUser(req).id, b.runId, b.nonce);
  });
  app.post('/activities/cafe/start', async (req) => activities.startCafe(ctx, requireUser(req).id));
  app.post('/activities/cafe/complete', async (req) => {
    const b = run.extend({ sequence: z.array(z.string().max(20)).max(10) }).parse(req.body);
    return activities.completeCafe(ctx, requireUser(req).id, b.runId, b.nonce, b.sequence);
  });
  app.post('/activities/comga_fryer/start', async (req) =>
    activities.startComgaActivity(ctx, requireUser(req).id),
  );
  app.post('/activities/comga_fryer/complete', async (req) => {
    const b = run
      .extend({
        hitPositions: z.array(z.number().min(0).max(1)).min(1).max(5).optional(),
        hitOffsets: z.array(z.number().min(-1).max(1)).min(1).max(5).optional(),
        chosenSauce: z.enum(['mam_toi_ot', 'xi_dau_hanh_phi']),
      })
      .parse(req.body);
    return activities.completeComgaActivity(ctx, requireUser(req).id, b.runId, b.nonce, {
      hitPositions: b.hitPositions,
      hitOffsets: b.hitOffsets,
      chosenSauce: b.chosenSauce,
    });
  });
  app.post('/activities/cyber_esports/start', async (req) =>
    activities.startCyberActivity(ctx, requireUser(req).id),
  );
  app.post('/activities/cyber_esports/complete', async (req) => {
    const b = run
      .extend({
        hits: z
          .array(
            z.object({
              id: z.number().int().min(0).max(30),
              col: z.number().int().min(0).max(10),
              reactionMs: z.number().min(0).max(30000),
            }),
          )
          .max(20),
      })
      .parse(req.body);
    return activities.completeCyberActivity(ctx, requireUser(req).id, b.runId, b.nonce, {
      hits: b.hits,
    });
  });
  app.post('/activities/company_bugfix/start', async (req) =>
    activities.startCompanyActivity(ctx, requireUser(req).id),
  );
  app.post('/activities/company_bugfix/complete', async (req) => {
    const b = run
      .extend({
        selectedStepIds: z.array(z.string().min(1).max(50)).max(8),
      })
      .parse(req.body);
    return activities.completeCompanyActivity(ctx, requireUser(req).id, b.runId, b.nonce, {
      selectedStepIds: b.selectedStepIds,
    });
  });
  app.post('/activities/dntu_scholar/start', async (req) =>
    activities.startDntuActivity(ctx, requireUser(req).id),
  );
  app.post('/activities/dntu_scholar/complete', async (req) => {
    const b = run
      .extend({
        answers: z.array(z.number().int().min(-1).max(3)).length(3),
      })
      .parse(req.body);
    return activities.completeDntuActivity(ctx, requireUser(req).id, b.runId, b.nonce, {
      answers: b.answers,
    });
  });
  app.post('/activities/cancel', async (req) => {
    const b = z.object({ runId: z.string().uuid() }).parse(req.body);
    await activities.cancelRun(ctx, requireUser(req).id, b.runId);
    return { ok: true };
  });

  // ---------------------------------------------------------------- events
  app.get('/events', async (req) => events.eventHub(ctx, requireUser(req).id));
  app.post('/events/:id/join', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return events.joinEvent(ctx, requireUser(req).id, id);
  });
  app.post('/events/:id/leave', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await events.leaveEvent(ctx, requireUser(req).id, id);
    return { ok: true };
  });

  // ---------------------------------------------------------------- shop + inventory
  app.get('/shop', async (req) => shop.catalog(ctx.db, requireUser(req).id));
  app.post('/shop/buy', async (req) => {
    const user = requireUser(req);
    const b = z
      .object({ itemId: z.string().min(1).max(60), quantity: z.number().int().min(1).max(10).default(1) })
      .parse(req.body);
    return shop.buyItem(ctx, user.id, b.itemId, b.quantity, idem(req.headers));
  });
  app.post('/shop/wishlist', async (req) => {
    const user = requireUser(req);
    const b = z.object({ itemId: z.string().max(60), wished: z.boolean() }).parse(req.body);
    await shop.toggleWishlist(ctx.db, user.id, b.itemId, b.wished);
    return { ok: true };
  });
  app.post('/inventory/equip', async (req) => {
    const user = requireUser(req);
    const b = z
      .object({
        itemId: z.string().max(60).nullable(),
        slot: z.enum(['hat', 'top', 'face', 'back', 'rod', 'boat', 'vehicle', 'sword']),
      })
      .parse(req.body);
    return { appearance: await shop.equip(ctx, user.id, b.itemId, b.slot) };
  });

  // Cave mineral / ore bag view & direct selling from Backpack anywhere
  app.get('/backpack/ores', async (req) => {
    const user = requireUser(req);
    const account = await caveTransaction(ctx, {
      userId: user.id,
      action: 'load',
      requestId: `load-${Date.now()}`,
    });
    return {
      resources: account.resources,
      coin: account.coin,
      highestFloor: account.highestFloor,
      potions: account.potions,
      weapon: account.weapon,
    };
  });
  app.post('/backpack/ores/sell', async (req) => {
    const user = requireUser(req);
    const reqId = optionalIdem(req.headers) ?? `bp-ore-${crypto.randomUUID()}`;
    const after = await caveTransaction(ctx, {
      userId: user.id,
      action: 'sell',
      requestId: reqId,
    });
    return {
      ok: true,
      coinEarned: Math.max(0, after.coinDelta ?? 0),
      coin: after.coin,
      resources: after.resources,
    };
  });

  // ---------------------------------------------------------------- apartments
  app.get('/apartments', async (req) => {
    requireUser(req);
    const q = z.object({ sort: z.enum(['score', 'recent', 'visits']).default('score') }).parse(req.query);
    return shop.publishedApartments(ctx.db, q.sort);
  });
  app.get('/apartments/:ownerId', async (req) => {
    const user = requireUser(req);
    const { ownerId } = z.object({ ownerId: z.string().uuid() }).parse(req.params);
    return shop.apartmentFor(ctx.db, ownerId, user.id);
  });
  app.post('/apartments/:ownerId/visit', async (req) => {
    const user = requireUser(req);
    const { ownerId } = z.object({ ownerId: z.string().uuid() }).parse(req.params);
    if (ownerId !== user.id) {
      // Count at most one visit per visitor per apartment per day.
      const first = await ctx.redis.set(`visit:${ownerId}:${user.id}`, '1', 'EX', 86400, 'NX');
      if (first)
        await ctx.db.query('UPDATE apartments SET visits = visits + 1 WHERE user_id = $1 AND published', [
          ownerId,
        ]);
    }
    return { ok: true };
  });
  app.put('/apartments/me', async (req) => {
    const user = requireUser(req);
    const b = z
      .object({
        name: z.string().trim().min(1).max(40),
        themeId: z.string().max(20),
        published: z.boolean(),
        objects: z
          .array(
            z.object({
              itemId: z.string().max(60),
              x: z.number().int().min(0).max(50),
              y: z.number().int().min(0).max(50),
              rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
            }),
          )
          .max(60),
      })
      .parse(req.body);
    const cleanName = sanitizeUserText(b.name, { maxLen: 40 });
    if (!cleanName) throw badRequest('invalid_name', 'Tên căn hộ không hợp lệ.');
    return shop.saveApartment(ctx, user.id, { ...b, name: cleanName });
  });
  app.get('/apartments/:ownerId/guestbook', async (req) => {
    const user = requireUser(req);
    const { ownerId } = z.object({ ownerId: z.string().uuid() }).parse(req.params);
    await shop.apartmentFor(ctx.db, ownerId, user.id);
    const r = await ctx.db.query<{
      id: string;
      message: string;
      created_at: Date;
      author_id: string;
      display_name: string;
    }>(
      `SELECT g.id, g.message, g.created_at, g.author_id, p.display_name FROM guestbook_entries g
         JOIN apartments a ON a.id = g.apartment_id JOIN profiles p ON p.user_id = g.author_id
        WHERE a.user_id = $1 ORDER BY g.created_at DESC LIMIT 50`,
      [ownerId],
    );
    return r.rows.map((g) => ({
      id: g.id,
      message: g.message,
      createdAt: g.created_at.toISOString(),
      authorId: g.author_id,
      authorName: g.display_name,
    }));
  });
  app.post('/apartments/:ownerId/guestbook', async (req) => {
    const user = requireUser(req);
    const { ownerId } = z.object({ ownerId: z.string().uuid() }).parse(req.params);
    const b = z.object({ message: z.string().trim().min(1).max(200) }).parse(req.body);
    const cleanMessage = sanitizeUserText(b.message, { maxLen: 200 });
    if (!cleanMessage) throw badRequest('empty_message', 'Lời nhắn không được để trống.');
    const apt = await shop.apartmentFor(ctx.db, ownerId, user.id);
    await ctx.db.query(
      'INSERT INTO guestbook_entries (apartment_id, author_id, message) VALUES ($1, $2, $3)',
      [apt.id, user.id, cleanMessage],
    );
    return { ok: true };
  });
  app.delete('/apartments/me/guestbook/:entryId', async (req) => {
    const user = requireUser(req);
    const { entryId } = z.object({ entryId: z.string().uuid() }).parse(req.params);
    await ctx.db.query(
      'DELETE FROM guestbook_entries g USING apartments a WHERE g.id = $1 AND a.id = g.apartment_id AND a.user_id = $2',
      [entryId, user.id],
    );
    return { ok: true };
  });

  // ---------------------------------------------------------------- social
  app.get('/players/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const r = await ctx.db.query<{
      display_name: string;
      status_text: string;
      fame: number;
      created_at: Date;
      score: number | null;
      published: boolean | null;
    }>(
      `SELECT p.display_name, p.status_text, p.fame, u.created_at, a.score, a.published
         FROM profiles p JOIN users u ON u.id = p.user_id LEFT JOIN apartments a ON a.user_id = p.user_id WHERE p.user_id = $1`,
      [id],
    );
    const p = r.rows[0];
    if (!p) throw notFound('Player not found.');
    const rel = await ctx.db.query<{ friend: boolean; muted: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM friends WHERE user_id = $1 AND friend_id = $2) AS friend,
              EXISTS (SELECT 1 FROM mutes WHERE user_id = $1 AND muted_id = $2) AS muted`,
      [user.id, id],
    );
    const badges = await ctx.db.query<{ placement: number; n: number }>(
      `SELECT placement, count(*)::int AS n FROM event_entries WHERE user_id = $1 AND placement <= 3 AND score > 0 GROUP BY placement`,
      [id],
    );
    return {
      id,
      displayName: p.display_name,
      statusText: p.status_text,
      fame: p.fame,
      title: fameTitle(p.fame),
      memberSince: p.created_at.toISOString(),
      apartment: p.published ? { score: p.score } : null,
      eventPodiums: badges.rows.map((b) => ({ placement: b.placement, count: b.n })),
      isFriend: rel.rows[0]!.friend,
      isMuted: rel.rows[0]!.muted,
      isSelf: id === user.id,
    };
  });
  app.get('/friends', async (req) => {
    const user = requireUser(req);
    const r = await ctx.db.query<{ friend_id: string; display_name: string; fame: number; mutual: boolean }>(
      `SELECT f.friend_id, p.display_name, p.fame,
              EXISTS (SELECT 1 FROM friends b WHERE b.user_id = f.friend_id AND b.friend_id = f.user_id) AS mutual
         FROM friends f JOIN profiles p ON p.user_id = f.friend_id WHERE f.user_id = $1 ORDER BY p.display_name`,
      [user.id],
    );
    const presence = await getPresence(
      ctx.redis,
      r.rows.map((f) => f.friend_id),
    );
    return r.rows.map((f) => ({
      id: f.friend_id,
      displayName: f.display_name,
      fame: f.fame,
      mutual: f.mutual,
      online: presence.has(f.friend_id),
      location: presence.get(f.friend_id)?.roomLabel ?? null,
    }));
  });
  app.post('/friends/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    if (id === user.id) throw badRequest('self', 'You are already your own best friend.');
    const count = await ctx.db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM friends WHERE user_id = $1',
      [user.id],
    );
    if ((count.rows[0]?.n ?? 0) >= 200) {
      throw badRequest('friends_limit', 'Danh sách bạn bè đã đạt giới hạn 200 người.');
    }
    await ctx.db.query(
      'INSERT INTO friends (user_id, friend_id) SELECT $1, user_id FROM profiles WHERE user_id = $2 ON CONFLICT DO NOTHING',
      [user.id, id],
    );
    return { ok: true };
  });
  app.delete('/friends/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await ctx.db.query('DELETE FROM friends WHERE user_id = $1 AND friend_id = $2', [user.id, id]);
    return { ok: true };
  });
  app.get('/mutes', async (req) => {
    const user = requireUser(req);
    const r = await ctx.db.query<{ muted_id: string; display_name: string }>(
      'SELECT m.muted_id, p.display_name FROM mutes m JOIN profiles p ON p.user_id = m.muted_id WHERE m.user_id = $1',
      [user.id],
    );
    return r.rows.map((m) => ({ id: m.muted_id, displayName: m.display_name }));
  });
  app.post('/mutes/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    if (id === user.id) throw badRequest('self', 'You cannot mute yourself.');
    const count = await ctx.db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM mutes WHERE user_id = $1',
      [user.id],
    );
    if ((count.rows[0]?.n ?? 0) >= 200) {
      throw badRequest('mutes_limit', 'Danh sách tắt tiếng đã đạt giới hạn 200 người.');
    }
    await ctx.db.query(
      'INSERT INTO mutes (user_id, muted_id) SELECT $1, user_id FROM profiles WHERE user_id = $2 ON CONFLICT DO NOTHING',
      [user.id, id],
    );
    return { ok: true };
  });
  app.delete('/mutes/:id', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await ctx.db.query('DELETE FROM mutes WHERE user_id = $1 AND muted_id = $2', [user.id, id]);
    return { ok: true };
  });
  app.post('/reports', async (req) => {
    const user = requireUser(req);
    const b = z
      .object({
        targetId: z.string().uuid(),
        reason: z.enum(['harassment', 'spam', 'cheating', 'inappropriate_name', 'other']),
        details: z.string().trim().max(500).default(''),
        context: z.record(z.string().max(64), z.unknown()).default({}),
      })
      .parse(req.body);
    if (b.targetId === user.id) throw badRequest('self', 'You cannot report yourself.');
    const ctxKeys = Object.keys(b.context);
    const ctxJson = JSON.stringify(b.context);
    if (ctxKeys.length > 20 || ctxJson.length > 4096) {
      throw badRequest('context_too_large', 'Dữ liệu ngữ cảnh báo cáo vượt quá giới hạn cho phép.');
    }
    const cleanDetails = sanitizeUserText(b.details, { maxLen: 500, allowNewlines: true });
    await ctx.db.query(
      'INSERT INTO reports (reporter_id, target_id, reason, details, context) VALUES ($1,$2,$3,$4,$5)',
      [user.id, b.targetId, b.reason, cleanDetails, ctxJson],
    );
    return { ok: true };
  });

  // ---------------------------------------------------------------- AI rewards
  app.get('/ai', async (req) => ai.aiOverview(ctx, requireUser(req).id));
  app.post('/ai/mint', async (req) => {
    const user = requireUser(req);
    const b = z.object({ cents: z.number().int().min(1).max(1_000_000) }).parse(req.body);
    return ai.mintCredit(ctx, user.id, b.cents, idem(req.headers));
  });
  app.post('/ai/keys', async (req) => {
    const user = requireUser(req);
    const b = z
      .object({
        modelIds: z.array(z.string().uuid()).min(1).max(10),
        budgetCents: z.number().int().min(1).max(1_000_000),
        label: z.string().trim().min(1).max(40).default('My key'),
      })
      .parse(req.body);
    const cleanLabel = sanitizeUserText(b.label, { maxLen: 40 }) || 'My key';
    return ai.createKey(ctx, user.id, { ...b, label: cleanLabel }, idem(req.headers));
  });
  app.post('/ai/keys/:id/rotate', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return ai.rotateKey(ctx, requireUser(req).id, id, optionalIdem(req.headers));
  });
  app.post('/ai/keys/:id/revoke', async (req) => {
    const user = requireUser(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const key = await ai.revokeKey(ctx, user.id, id);
    return ai.publicKey(key, await ai.modelMap(ctx.db));
  });
  app.get('/ai/keys/:id/usage', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return ai.keyUsage(ctx, requireUser(req).id, id);
  });
}
