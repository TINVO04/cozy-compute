import { randomUUID } from 'node:crypto';
import { autoSolveTensionPlan, zoneCenter } from '@cozy/game-data';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { sanitizeUserText } from '../src/services/text-sanitize.js';
import { api, createHarness, createModel, makeEligible, register, type Harness } from './harness.js';

describe('API security, anti-DDoS, anti-spam, and economy anti-cheat', () => {
  let h: Harness;
  let admin: { token: string; id: string; email: string };
  let ipSeq = 10;

  const reg = async (email?: string) => {
    ipSeq++;
    const remoteAddress = `198.51.101.${ipSeq}`;
    const e = email ?? `sec-user-${ipSeq}-${Date.now()}@test.local`;
    const res = await api<{ token: string; user: { id: string } }>(h, 'POST', '/auth/register', {
      remoteAddress,
      body: {
        email: e,
        password: 'correct horse battery',
        displayName: `SecU${ipSeq}x${Math.floor(Math.random() * 1e4)}`,
      },
    });
    if (res.status !== 200) throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
    return { token: res.body.token, id: res.body.user.id, email: e };
  };

  beforeAll(async () => {
    h = await createHarness({
      SECURITY_RATE_LIMIT_SCALE: '1',
      DISABLE_AUTO_BAN: 'false',
      AUTH_RATE_LIMIT_PER_MIN: '5',
      ALLOW_PRIVATE_UPSTREAM_URLS: 'false',
    });
    admin = await register(h, 'admin@test.local');
  });

  afterAll(async () => {
    await h?.close();
  });

  it('sets hardened HTTP security headers, strict CORS exposed headers, sanitizes request IDs, and blocks oversized/proto payloads', async () => {
    const res = await api(h, 'GET', '/healthz', {
      headers: {
        origin: 'http://localhost:5173',
        'x-request-id': 'bad id\r\n<script>alert(1)</script>',
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(String(res.headers['content-security-policy'])).toContain("default-src 'none'");
    expect(String(res.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(String(res.headers['access-control-expose-headers'])).toContain('Retry-After');
    expect(String(res.headers['access-control-expose-headers'])).toContain('X-RateLimit-Limit');
    expect(String(res.headers['x-request-id'])).toMatch(/^[0-9a-f-]{36}$/);

    // Untrusted public 172.0.0.1 origin must NOT be echoed in ACAO (RFC1918 is 172.16-31 only).
    const badOrigin = await api(h, 'GET', '/healthz', {
      headers: { origin: 'http://172.0.0.1:5173' },
    });
    expect(badOrigin.headers['access-control-allow-origin']).toBeUndefined();

    // Oversized body (> 64KB) -> 413 payload_too_large
    const huge = await h.app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '198.51.100.201',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(70_000) }),
    });
    expect(huge.statusCode).toBe(413);
    expect(JSON.parse(huge.body).error.code).toBe('payload_too_large');

    // JSON prototype poisoning -> 400 bad_request
    const proto = await h.app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '198.51.100.202',
      headers: { 'content-type': 'application/json' },
      payload: '{"__proto__":{"polluted":true},"email":"a@b.co","password":"password123"}',
    });
    expect(proto.statusCode).toBe(400);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('defeats X-Forwarded-For spoofing on rate limits and protects /metrics from forged 127.0.0.1', async () => {
    // Spoofed X-Forwarded-For: 127.0.0.1 must NEVER grant access to /metrics
    const spoofedMetrics = await api(h, 'GET', '/metrics', {
      remoteAddress: '198.51.100.10',
      headers: { 'x-forwarded-for': '127.0.0.1' },
    });
    expect(spoofedMetrics.status).toBe(404);

    // Even from loopback, if X-Forwarded-For is present (proxied request), /metrics returns 404
    const proxiedMetrics = await api(h, 'GET', '/metrics', {
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '127.0.0.1' },
    });
    expect(proxiedMetrics.status).toBe(404);

    // Valid x-internal-secret or direct loopback without forwarding headers is allowed
    const secretMetrics = await h.app.inject({
      method: 'GET',
      url: '/metrics',
      remoteAddress: '198.51.100.10',
      headers: { 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
    });
    expect(secretMetrics.statusCode).toBe(200);
    expect(secretMetrics.body).toContain('# TYPE cozy_');

    // Direct loopback without forwarding headers is also allowed
    const localMetrics = await h.app.inject({
      method: 'GET',
      url: '/metrics',
      remoteAddress: '127.0.0.1',
    });
    expect(localMetrics.statusCode).toBe(200);

    // Rotating forged X-Forwarded-For from an untrusted peer MUST still hit the 5/min auth.login limit
    let hit429 = false;
    for (let i = 0; i < 7; i++) {
      const r = await api(h, 'POST', '/auth/login', {
        remoteAddress: '198.51.100.50',
        headers: { 'x-forwarded-for': `203.0.113.${i + 1}` },
        body: { email: `nobody${i}@test.local`, password: 'wrongpassword123' },
      });
      if (r.status === 429) {
        hit429 = true;
        expect(r.body.error.code).toBe('rate_limited');
        expect(r.body.error.retryAfterSec).toBeGreaterThanOrEqual(1);
        expect(Number(r.headers['retry-after'])).toBeGreaterThanOrEqual(1);
        expect(r.headers['x-ratelimit-limit']).toBeDefined();
        break;
      }
    }
    expect(hit429).toBe(true);
  });

  it('enforces per-user rate limits AFTER authHook (isolating NAT users and preventing IP-rotation bypass)', async () => {
    const owner = await reg(`owner-gb-${Date.now()}@test.local`);
    const userA = await reg(`usera-gb-${Date.now()}@test.local`);
    const userB = await reg(`userb-gb-${Date.now()}@test.local`);
    await api(h, 'PUT', '/apartments/me', {
      token: owner.token,
      body: { name: 'Open Home', themeId: 'cozy', published: true, objects: [] },
    });

    // User A rotates IPs across 6 guestbook posts -> still hits 5/min per-user bucket on post #6
    for (let i = 0; i < 5; i++) {
      const ok = await api(h, 'POST', `/apartments/${owner.id}/guestbook`, {
        token: userA.token,
        remoteAddress: `198.51.100.${60 + i}`,
        body: { message: `Hello ${i}` },
      });
      expect(ok.status).toBe(200);
    }
    const blockedA = await api(h, 'POST', `/apartments/${owner.id}/guestbook`, {
      token: userA.token,
      remoteAddress: '198.51.100.99',
      body: { message: 'Spam #6' },
    });
    expect(blockedA.status).toBe(429);
    expect(blockedA.body.error.code).toBe('rate_limited');

    // User B sharing the same IP as User A's last request is NOT collateral-blocked
    const okB = await api(h, 'POST', `/apartments/${owner.id}/guestbook`, {
      token: userB.token,
      remoteAddress: '198.51.100.99',
      body: { message: 'Friendly note from B' },
    });
    expect(okB.status).toBe(200);
  });

  it('locks accounts after distributed login brute-force, prevents OTP enumeration/brute-force, and rate-limits farm auth', async () => {
    const victimEmail = `victim-${Date.now()}@test.local`;
    const victim = await reg(victimEmail);

    // 5 wrong passwords from 5 DIFFERENT IPs -> triggers per-email account lockout
    let lockedStatus = 0;
    let lockedCode = '';
    for (let i = 0; i < 5; i++) {
      const r = await api(h, 'POST', '/auth/login', {
        remoteAddress: `198.51.100.${110 + i}`,
        body: { email: victimEmail, password: `bad-guess-${i}` },
      });
      if (r.status === 429) {
        lockedStatus = r.status;
        lockedCode = r.body.error.code;
      }
    }
    expect(lockedStatus).toBe(429);
    expect(lockedCode).toBe('account_locked');

    // Even the CORRECT password from a fresh IP is blocked while locked!
    const validWhileLocked = await api(h, 'POST', '/auth/login', {
      remoteAddress: '198.51.100.120',
      body: { email: victimEmail, password: 'correct horse battery' },
    });
    expect(validWhileLocked.status).toBe(429);
    expect(validWhileLocked.body.error.code).toBe('account_locked');

    // Admin clears lockout via DELETE /admin/security/blocks/lockout/:target -> login immediately recovers
    const blocksBefore = await api(h, 'GET', '/admin/security/blocks?type=lockout', {
      token: admin.token,
    });
    expect(blocksBefore.status).toBe(200);
    expect(blocksBefore.body.items.length).toBeGreaterThanOrEqual(1);

    const clearRes = await api(
      h,
      'DELETE',
      `/admin/security/blocks/lockout/${encodeURIComponent(victimEmail)}`,
      { token: admin.token },
    );
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.removed).toBe(true);

    const recovered = await api(h, 'POST', '/auth/login', {
      remoteAddress: '198.51.100.121',
      body: { email: victimEmail, password: 'correct horse battery' },
    });
    expect(recovered.status).toBe(200);

    // Anti-enumeration on /auth/send-otp: existing verified email and unknown email return identical 200 shape
    const otpExisting = await api(h, 'POST', '/auth/send-otp', {
      remoteAddress: '198.51.100.122',
      body: { email: victimEmail, mode: 'register' },
    });
    const otpUnknownReverify = await api(h, 'POST', '/auth/send-otp', {
      remoteAddress: '198.51.100.123',
      body: { email: 'never-existed@test.local', mode: 'reverify' },
    });
    expect(otpExisting.status).toBe(200);
    expect(otpUnknownReverify.status).toBe(200);
    expect(otpExisting.body).toEqual(otpUnknownReverify.body);

    // OTP attempt cap: send verification OTP for a fresh logged-in user, fail 5 times -> otp_locked & real OTP invalidated
    const otpUser = await reg(`otp-cap-${Date.now()}@test.local`);
    const sendUserOtp = await api(h, 'POST', '/player/send-verification-otp', {
      token: otpUser.token,
      remoteAddress: '198.51.100.124',
    });
    expect(sendUserOtp.status).toBe(200);
    const realOtp = h.mailer.sentEmails.at(-1)?.otp;
    expect(realOtp).toMatch(/^\d{6}$/);

    let otpLocked = false;
    for (let i = 0; i < 5; i++) {
      const wrong = realOtp === '000000' ? '111111' : '000000';
      const r = await api(h, 'POST', '/player/verify-email', {
        token: otpUser.token,
        remoteAddress: `198.51.100.${130 + i}`,
        body: { otp: wrong },
      });
      if (r.status === 400 && r.body.error.code === 'otp_locked') {
        otpLocked = true;
      }
    }
    expect(otpLocked).toBe(true);

    // Real OTP no longer works after invalidation
    const replayValidOtp = await api(h, 'POST', '/player/verify-email', {
      token: otpUser.token,
      remoteAddress: '198.51.100.140',
      body: { otp: realOtp },
    });
    expect(replayValidOtp.status).toBe(400);

    // /api/farm/auth enforces strict 6/min limit against farm password brute force
    await api(h, 'PUT', '/api/farm/settings', {
      token: victim.token,
      body: { isPublic: false, password: 'farm-secret-pass' },
    });
    const guest = await reg(`farm-brute-${Date.now()}@test.local`);
    let farmAuth429 = false;
    for (let i = 0; i < 8; i++) {
      const r = await api(h, 'POST', '/api/farm/auth', {
        token: guest.token,
        remoteAddress: '198.51.100.141',
        body: { farmOwnerId: victim.id, password: `wrong-${i}` },
      });
      if (r.status === 429) {
        farmAuth429 = true;
        break;
      }
    }
    expect(farmAuth429).toBe(true);
  });

  it('powers Admin Security Telemetry API, Realtime event ingestion, progressive auto-ban, and live 1-click IP/User block & unblock', async () => {
    const player = await reg(`sec-target-${Date.now()}@test.local`);

    // Regular player is denied across all Admin Security & Internal routes
    expect((await api(h, 'GET', '/admin/security/overview', { token: player.token })).status).toBe(403);
    expect((await api(h, 'GET', '/admin/security/blocks', { token: player.token })).status).toBe(403);
    expect((await api(h, 'GET', '/admin/security/events', { token: player.token })).status).toBe(403);
    expect(
      (
        await api(h, 'POST', '/admin/security/blocks', {
          token: player.token,
          body: { targetType: 'ip', target: '203.0.113.9', durationSec: 300, reason: 'hack' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await api(h, 'POST', '/internal/security/events', {
          token: player.token,
          body: { source: 'realtime', category: 'ws_flood', severity: 'high', action: 'kick' },
        })
      ).status,
    ).toBe(403);

    const overviewBefore = await api(h, 'GET', '/admin/security/overview?window=1h', {
      token: admin.token,
    });
    expect(overviewBefore.status).toBe(200);
    const wsDropsBefore = overviewBefore.body.totals.wsDrops as number;
    const antiCheatBefore = overviewBefore.body.totals.antiCheatAlerts as number;

    // Realtime ingests WS flood, chat_spam, malformed_packet, and anti_cheat via /internal/security/events
    const ingest = await api(h, 'POST', '/internal/security/events', {
      headers: { 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      body: {
        source: 'realtime',
        category: 'ws_flood',
        severity: 'high',
        action: 'ws_flood_kick',
        ip: '203.0.113.77',
        userId: player.id,
        room: 'town',
        bucket: 'ws.chat',
        detail: { strikes: 5 },
      },
    });
    expect(ingest.status).toBe(200);

    const ingestChatSpam = await api(h, 'POST', '/internal/security/events', {
      headers: { 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      body: {
        source: 'realtime',
        category: 'chat_spam',
        severity: 'medium',
        action: 'chat_duplicate_drop',
        ip: '203.0.113.77',
        userId: player.id,
        room: 'town',
        bucket: 'ws.chat',
      },
    });
    expect(ingestChatSpam.status).toBe(200);

    const ingestMalformed = await api(h, 'POST', '/internal/security/events', {
      headers: { 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      body: {
        source: 'realtime',
        category: 'malformed_packet',
        severity: 'medium',
        action: 'invalid_schema_drop',
        ip: '203.0.113.77',
        userId: player.id,
        room: 'town',
        bucket: 'ws.packet',
      },
    });
    expect(ingestMalformed.status).toBe(200);

    const ingestAntiCheat = await api(h, 'POST', '/internal/security/events', {
      headers: { 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      body: {
        source: 'realtime',
        category: 'anti_cheat',
        severity: 'high',
        action: 'speed_hack_detected',
        ip: '203.0.113.77',
        userId: player.id,
        room: 'town',
        detail: { speedRatio: 3.4 },
      },
    });
    expect(ingestAntiCheat.status).toBe(200);

    // Admin blocks offending IP -> target gets 403 ip_blocked -> Admin unblocks -> target recovers
    const blockIp = await api(h, 'POST', '/admin/security/blocks', {
      token: admin.token,
      body: { targetType: 'ip', target: '203.0.113.77', durationSec: 300, reason: 'Red-team flood' },
    });
    expect(blockIp.status).toBe(201);
    expect(blockIp.body.block.target).toBe('203.0.113.77');

    const denied = await api(h, 'GET', '/auth/config', { remoteAddress: '203.0.113.77' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('ip_blocked');
    expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);

    const overview = await api(h, 'GET', '/admin/security/overview?window=1h', { token: admin.token });
    expect(overview.status).toBe(200);
    expect(overview.body.totals.activeIpBlocks).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.wsDrops).toBeGreaterThanOrEqual(wsDropsBefore + 3);
    expect(overview.body.totals.antiCheatAlerts).toBeGreaterThanOrEqual(antiCheatBefore + 1);

    const rtFlag = await h.ctx.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM abuse_flags WHERE user_id = $1 AND type = 'rt:speed_hack_detected'`,
      [player.id],
    );
    expect(rtFlag.rows[0]!.n).toBe(1);

    const persistedAc = await h.ctx.db.query<{ category: string }>(
      `SELECT category FROM security_events WHERE id = $1`,
      [ingestAntiCheat.body.id],
    );
    expect(persistedAc.rows[0]?.category).toBe('anti_cheat');

    const eventsRes = await api(h, 'GET', '/admin/security/events?category=ws_flood&limit=10', {
      token: admin.token,
    });
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.events.some((e: { action: string }) => e.action === 'ws_flood_kick')).toBe(true);

    const acEventsRes = await api(h, 'GET', '/admin/security/events?category=anti_cheat&limit=10', {
      token: admin.token,
    });
    expect(acEventsRes.status).toBe(200);
    expect(
      acEventsRes.body.events.some(
        (e: { category: string; action: string }) =>
          e.category === 'anti_cheat' && e.action === 'speed_hack_detected',
      ),
    ).toBe(true);

    const unblockIp = await api(
      h,
      'DELETE',
      `/admin/security/blocks/ip/${encodeURIComponent('203.0.113.77')}`,
      { token: admin.token },
    );
    expect(unblockIp.status).toBe(200);
    expect(unblockIp.body.removed).toBe(true);

    const recovered = await api(h, 'GET', '/auth/config', { remoteAddress: '203.0.113.77' });
    expect(recovered.status).toBe(200);

    // Admin blocks a user -> sessions revoked -> cannot block another admin
    const blockUser = await api(h, 'POST', '/admin/security/blocks', {
      token: admin.token,
      body: { targetType: 'user', target: player.id, durationSec: 300, reason: 'Spam test' },
    });
    expect(blockUser.status).toBe(201);
    expect((await api(h, 'GET', '/me', { token: player.token })).status).toBe(401);

    const unblockUser = await api(h, 'DELETE', `/admin/security/blocks/user/${player.id}`, {
      token: admin.token,
    });
    expect(unblockUser.status).toBe(200);
    expect(unblockUser.body.removed).toBe(true);

    // Second admin cannot be suspended by first admin
    const admin2 = await reg(`admin2-${Date.now()}@test.local`);
    await h.ctx.db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [admin2.id]);
    const suspendAdmin = await api(h, 'POST', `/admin/players/${admin2.id}/status`, {
      token: admin.token,
      body: { status: 'suspended' },
    });
    expect(suspendAdmin.status).toBe(403);

    // Progressive IP strikes escalate repeated 429 flood into automatic 403 ip_blocked
    let autoBlocked = false;
    for (let i = 0; i < 30; i++) {
      const r = await api(h, 'POST', '/auth/login', {
        remoteAddress: '203.0.113.210',
        body: { email: `flood-${i}@test.local`, password: 'wrongpassword123' },
      });
      if (r.status === 403 && r.body.error.code === 'ip_blocked') {
        autoBlocked = true;
        break;
      }
    }
    expect(autoBlocked).toBe(true);
  });

  it('rejects weak production secrets, SSRF upstream URLs, and prototype-chain config keys', async () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@db/c',
        REDIS_URL: 'redis://redis:6379',
        INTERNAL_SECRET: 'short-secret-1234',
        LITELLM_MASTER_KEY: 'sk-real-prod-key-1234567890',
      }),
    ).toThrow(/INTERNAL_SECRET/);

    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@db/c',
        REDIS_URL: 'redis://redis:6379',
        INTERNAL_SECRET: 'a9f8e7d6c5b4a392817263544536271890abcdef',
        LITELLM_MASTER_KEY: 'sk-cozy-dev-key',
      }),
    ).toThrow(/LITELLM_MASTER_KEY/);

    // SSRF: metadata IP and loopback blocked in /admin/models when ALLOW_PRIVATE_UPSTREAM_URLS=false
    for (const badUrl of [
      'http://169.254.169.254/latest/meta-data',
      'http://127.0.0.1:6379',
      'https://10.0.0.5/v1',
      'http://postgres:5432',
    ]) {
      const ssrf = await api(h, 'POST', '/admin/models', {
        token: admin.token,
        body: {
          slug: `ssrf-${Math.floor(Math.random() * 1e6)}`,
          displayName: 'SSRF Test',
          publicModelName: `ssrf-${Math.floor(Math.random() * 1e6)}`,
          upstreamModelName: 'gpt-4o-mini',
          upstreamBaseUrl: badUrl,
          secretRef: 'UPSTREAM_KEY_1',
          enabled: true,
          creditMultiplier: 1,
          inputCostPerMtok: 1,
          outputCostPerMtok: 2,
          rpm: 10,
          tpm: 10000,
        },
      });
      expect(ssrf.status).toBe(400);
      expect(ssrf.body.error.code).toBe('invalid_upstream_url');
    }

    // Prototype-chain key ("constructor") rejected on /admin/activities/:slug
    const protoKey = await api(h, 'PUT', '/admin/activities/fishing', {
      token: admin.token,
      body: { enabled: true, config: { toString: 1 } },
    });
    expect(protoKey.status).toBe(400);
    expect(protoKey.body.error.code).toBe('unknown_keys');
  });

  it('prevents concurrent AI key rotation budget cloning, Mythic Fish hijack/nerf, and Artisan quality laundering', async () => {
    // 1. Concurrent AI rotateKey race (C4)
    const model = await createModel(h, admin.token, {
      slug: 'sec-rotate-model',
      publicModelName: 'sec-rotate-model',
      upstreamBaseUrl: 'https://api.openai.com/v1',
    });
    const aiPlayer = await reg(`ai-rot-${Date.now()}@test.local`);
    await makeEligible(h, aiPlayer.id, 100_000);
    const minted = await api(h, 'POST', '/ai/mint', {
      token: aiPlayer.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { cents: 200 },
    });
    expect(minted.status).toBe(200);
    const created = await api(h, 'POST', '/ai/keys', {
      token: aiPlayer.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { modelIds: [model.id], budgetCents: 200, label: 'Race Key' },
    });
    expect(created.status).toBe(200);

    const rotResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        api(h, 'POST', `/ai/keys/${created.body.keyId}/rotate`, {
          token: aiPlayer.token,
          remoteAddress: '198.51.100.160',
        }),
      ),
    );
    expect(rotResults.filter((r) => r.status === 200)).toHaveLength(1);
    expect(rotResults.filter((r) => r.status === 409)).toHaveLength(4);
    const activeKeys = await h.ctx.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM player_ai_keys WHERE user_id = $1 AND status = 'active'`,
      [aiPlayer.id],
    );
    expect(activeKeys.rows[0]!.n).toBe(1);

    // 2. Mythic Fish unauthorized release hijack / exhaustion griefing (C5)
    const p1 = await reg(`mythic-1-${Date.now()}@test.local`);
    const p2 = await reg(`mythic-2-${Date.now()}@test.local`);
    h.positions.set(p1.id, { room: 'ocean', x: 900, y: 780, at: h.clock.now });
    await h.ctx.db.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity, equipped_slot) VALUES ($1, 'boat_coracle', 1, 'boat')`,
      [p1.id],
    );
    const summon = await api(h, 'POST', '/admin/fishing/mythic-event/summon', {
      token: admin.token,
      body: { speciesId: 'kunpeng_divine_ray', roomKind: 'ocean', durationSeconds: 600 },
    });
    expect(summon.status).toBe(200);
    const hook = await api(h, 'POST', '/activities/fishing/mythic-hook', { token: p1.token });
    expect(hook.status).toBe(200);

    // p2 tries to release p1's hook to grief and stack exhaustionStacks -> MUST be 403!
    const hijack = await api(h, 'POST', '/activities/fishing/mythic-release', {
      token: p2.token,
      body: { eventId: summon.body.active.eventId, reason: 'line_snapped' },
    });
    expect(hijack.status).toBe(403);
    const evAfter = await api(h, 'GET', '/activities/fishing/mythic-event');
    expect(evAfter.body.active.hookedByUserId).toBe(p1.id);
    expect(evAfter.body.active.exhaustionStacks).toBe(0);

    // 3. Farm Artisan quality laundering via mixed-quality start+cancel (C6)
    const farmer = await reg(`farmer-sec-${Date.now()}@test.local`);
    await api(h, 'GET', '/api/farm/me', { token: farmer.token });
    const farmRow = await h.ctx.db.query<{ id: string }>('SELECT id FROM farms WHERE user_id = $1', [
      farmer.id,
    ]);
    const farmId = farmRow.rows[0]!.id;
    await h.ctx.db.query('UPDATE farms SET farm_level = 10 WHERE id = $1', [farmId]);
    // Recipe 'recipe_rice_flour' consumes 4 crop_rice_harvest.
    // Seed 3 normal + 1 prismatic -> previously laundered all 4 into prismatic on start+cancel!
    await h.ctx.db.query(
      `INSERT INTO farm_warehouse_items (farm_id, item_id, category, quantity, qty_silver, qty_gold, qty_prismatic)
       VALUES ($1, 'crop_rice_harvest', 'crop', 4, 0, 0, 1)`,
      [farmId],
    );
    const jobStart = await api(h, 'POST', '/api/farm/artisan/start', {
      token: farmer.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { recipeId: 'recipe_rice_flour', quantity: 1 },
    });
    expect(jobStart.status).toBe(200);
    // Input quality MUST be 'normal' (min quality consumed), NOT 'prismatic'!
    expect(jobStart.body.job.inputQuality).toBe('normal');

    const jobCancel = await api(h, 'POST', '/api/farm/artisan/cancel', {
      token: farmer.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { jobId: jobStart.body.job.id },
    });
    expect(jobCancel.status).toBe(200);
    const riceRow = await h.ctx.db.query<{
      quantity: number;
      qty_silver: number;
      qty_gold: number;
      qty_prismatic: number;
    }>(
      `SELECT quantity, qty_silver, qty_gold, qty_prismatic FROM farm_warehouse_items WHERE farm_id = $1 AND item_id = 'crop_rice_harvest'`,
      [farmId],
    );
    expect(riceRow.rows[0]!.quantity).toBe(4);
    expect(riceRow.rows[0]!.qty_silver).toBe(0);
    expect(riceRow.rows[0]!.qty_gold).toBe(0);
    expect(riceRow.rows[0]!.qty_prismatic).toBe(1);
  });

  it('rejects Cafe speed-bots, Fishing instant tension catches, and sanitizes Zalgo/BiDi text', async () => {
    const bot = await reg(`bot-sec-${Date.now()}@test.local`);
    const cafePos = zoneCenter('cafe');
    h.positions.set(bot.id, { room: 'town', x: cafePos.x, y: cafePos.y, at: h.clock.now });
    const startCafe = await api(h, 'POST', '/activities/cafe/start', { token: bot.token });
    expect(startCafe.status).toBe(200);
    // Complete in 150ms (impossible speed) -> rejected with 0 coin + abuse flag!
    h.clock.now += 150;
    const fastCafe = await api(h, 'POST', '/activities/cafe/complete', {
      token: bot.token,
      body: { runId: startCafe.body.runId, nonce: startCafe.body.nonce, sequence: startCafe.body.order },
    });
    expect(fastCafe.status).toBe(200);
    expect(fastCafe.body.outcome).toBe('too_fast');
    const balAfterCafe = (await api(h, 'GET', '/me', { token: bot.token })).body.balances.coin;
    expect(balAfterCafe).toBe(300);

    // Fishing instant tension fight rejection
    h.positions.set(bot.id, { room: 'ocean', x: 1100, y: 800, at: h.clock.now });
    await h.ctx.db.query(
      `INSERT INTO inventory_items (user_id, item_id, quantity, equipped_slot) VALUES ($1, 'boat_trawler', 1, 'boat'), ($1, 'rod_eternal_cosmos', 1, 'rod')`,
      [bot.id],
    );
    h.rngQueue.push(0.999999);
    const startFish = await api(h, 'POST', '/activities/fishing/start', {
      token: bot.token,
      body: { castPowerRatio: 0.9 },
    });
    expect(startFish.status).toBe(200);
    const telemetry = autoSolveTensionPlan(startFish.body.tensionPlan);
    // Advance only to biteAt + 100ms (way shorter than telemetry fight duration!)
    h.clock.now += startFish.body.biteInMs + 100;
    const instantFish = await api(h, 'POST', '/activities/fishing/complete', {
      token: bot.token,
      body: { runId: startFish.body.runId, nonce: startFish.body.nonce, tensionTelemetry: telemetry },
    });
    expect(instantFish.status).toBe(200);
    expect(instantFish.body.outcome).toBe('got_away');
    expect((await api(h, 'GET', '/me', { token: bot.token })).body.balances.coin).toBe(300);

    // Verify API-side anti-cheat emits canonical 'anti_cheat' category & increments overview antiCheatAlerts
    const apiAcEvents = await api(h, 'GET', '/admin/security/events?category=anti_cheat&limit=20', {
      token: admin.token,
    });
    expect(apiAcEvents.status).toBe(200);
    expect(
      apiAcEvents.body.events.some(
        (e: { category: string; action: string }) =>
          e.category === 'anti_cheat' && e.action === 'cafe_impossible_speed',
      ),
    ).toBe(true);
    expect(
      apiAcEvents.body.events.some(
        (e: { category: string; action: string }) =>
          e.category === 'anti_cheat' && e.action === 'fishing_instant_catch',
      ),
    ).toBe(true);
    const acOverview = await api(h, 'GET', '/admin/security/overview?window=1h', {
      token: admin.token,
    });
    expect(acOverview.status).toBe(200);
    expect(acOverview.body.totals.antiCheatAlerts).toBeGreaterThanOrEqual(2);

    // Unicode BiDi / Zalgo / Control-Char sanitization preserves Vietnamese
    const zalgoInput = `Phở Bò\u202E Biên Hòa ệổữ a${'\u0301'.repeat(20)}\u200B\x07`;
    const clean = sanitizeUserText(zalgoInput, { maxLen: 60 });
    expect(clean).toContain('Phở Bò');
    expect(clean).toContain('Biên Hòa ệổữ');
    expect(clean).not.toContain('\u202E');
    expect(clean).not.toContain('\u200B');
    expect(clean).not.toContain('\x07');
    expect(clean.length).toBeLessThan(35);
  });
});
