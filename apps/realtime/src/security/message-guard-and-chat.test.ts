import type { Client } from '@colyseus/core';
import { DEFAULT_APPEARANCE } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { cleanChat } from '../chat.js';
import { setDeps } from '../rooms/base.js';
import { UniversityRoom } from '../rooms/university.js';
import { setSecurityConfig, WS_CLOSE } from './config.js';
import { inspectPayload, TokenBucket } from './guard.js';
import { applyTempBlock, applyTempMute, reportRealtimeSecurityEvent, SEC_KEYS } from './redis-security.js';

describe('chat sanitization, payload inspection & BaseRoom progressive anti-spam strikes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    setSecurityConfig(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setSecurityConfig(null);
  });

  it('sanitizes Zalgo, BiDi overrides, C1 controls, zero-width profanity evasion while preserving Vietnamese', () => {
    // Vietnamese NFC preserved cleanly
    expect(cleanChat('Xin chào Biên Hòa! Phở bò 100%')).toBe('Xin chào Biên Hòa! Phở bò 100%');

    // Zalgo combining-mark stack capped to <= 2 marks per base character
    const zalgo = `a${'\u0301'.repeat(40)}b${'\u0308'.repeat(30)}`;
    expect(cleanChat(zalgo).length).toBeLessThanOrEqual(6);

    // BiDi RTL override, C1 controls, zero-width & line separators stripped
    expect(cleanChat('hi\u202Eevil\u0085\u200B\uFEFF\u2028there')).toBe('hievilthere');

    // Zero-width evasion of blocked words is caught, while non-blocked substrings ("skys") are untouched
    expect(cleanChat('you k\u200Bys now')).toBe('you *** now');
    expect(cleanChat('blue skys today')).toBe('blue skys today');

    // Custom length cap works for Bida table names
    expect(cleanChat('Bàn bida siêu cấp vô địch toàn vũ trụ 99999', 30).length).toBeLessThanOrEqual(30);
  });

  it('rejects prototype pollution keys, deep nesting, oversized payloads and NaN/Infinity in inspectPayload', () => {
    expect(inspectPayload({ x: 1, y: 2 }).ok).toBe(true);
    expect(inspectPayload(JSON.parse('{"__proto__":{"a":1}}')).ok).toBe(false);
    expect(inspectPayload({ a: { b: { c: { d: { e: 1 } } } } }, { maxDepth: 4 }).ok).toBe(false);
    expect(inspectPayload({ x: Number.NaN }).ok).toBe(false);
    expect(inspectPayload({ x: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(inspectPayload({ s: 'a'.repeat(2000) }, { maxStringLength: 1024 }).ok).toBe(false);
  });

  it('enforces continuous TokenBucket refill and retryAfter calculation', () => {
    const tb = new TokenBucket(2, 1, 1000);
    expect(tb.consume(1, 1000).ok).toBe(true);
    expect(tb.consume(1, 1000).ok).toBe(true);
    const denied = tb.consume(1, 1000);
    expect(denied.ok).toBe(false);
    expect(denied.retryAfterSec).toBe(1);
    expect(tb.consume(1, 2000).ok).toBe(true);
  });

  it('blocks emote/ping/mute floods, caps mute list at 200, prevents ping reflection, and escalates spam to mute & 4029 kick', async () => {
    const kv = new Map<string, string>();
    const zadd = vi.fn(async () => 1);
    const lpush = vi.fn(async () => 1);
    const hincrby = vi.fn(async () => 1);
    const reportSecurityEvent = vi.fn().mockResolvedValue({ ok: true });
    setDeps({
      api: { reportSecurityEvent } as unknown as ApiClient,
      redis: {
        get: vi.fn(async (k: string) => kv.get(k) ?? null),
        set: vi.fn(async (k: string, v: string) => {
          kv.set(k, v);
          return 'OK';
        }),
        incr: vi.fn(async () => 1),
        expire: vi.fn(async () => 1),
        zadd,
        hset: vi.fn(async () => 1),
        hdel: vi.fn(async () => 1),
        hincrby,
        lpush,
        ltrim: vi.fn(async () => 'OK'),
        publish: vi.fn(async () => 1),
      } as unknown as Redis,
    });

    const room = new UniversityRoom();
    const handlers = new Map<string, (c: Client, msg: unknown) => void>();
    vi.spyOn(room, 'onMessage').mockImplementation((type, cb) => {
      handlers.set(String(type), cb as (c: Client, msg: unknown) => void);
      return room;
    });
    vi.spyOn(room, 'setSimulationInterval').mockImplementation(() => undefined);
    vi.spyOn(room, 'setPatchRate').mockImplementation(() => undefined);
    room.onCreate();

    const makeClient = (sessionId: string) =>
      ({
        sessionId,
        send: vi.fn(),
        leave: vi.fn(),
      }) as unknown as Client;

    const cPing = makeClient('sess_ping');
    const cMute = makeClient('sess_mute');
    const cSpam = makeClient('sess_spam');
    room.clients.push(cPing, cMute, cSpam);

    const join = (c: Client, uid: string) =>
      room.onJoin(
        c,
        {},
        {
          userId: uid,
          role: 'player',
          displayName: uid,
          statusText: '',
          fame: 0,
          appearance: { ...DEFAULT_APPEARANCE },
          muted: [],
          _clientIp: '203.0.113.10',
        },
      );

    join(cPing, 'u_ping');
    join(cMute, 'u_mute');
    join(cSpam, 'u_spam');

    // 1. Oversized ping rejected at payload guard; small non-numeric ping sanitized to 0 (no reflection)
    handlers.get('ping')!(cPing, { t: 'A'.repeat(200) });
    expect(cPing.send).toHaveBeenCalledWith(
      'security:cooldown',
      expect.objectContaining({ bucket: 'ws.ping' }),
    );
    expect(cPing.send).not.toHaveBeenCalledWith('pong', expect.anything());
    handlers.get('ping')!(cPing, { t: 'evil-str' });
    expect(cPing.send).toHaveBeenCalledWith('pong', { t: 0 });
    handlers.get('ping')!(cPing, { t: 123456 });
    expect(cPing.send).toHaveBeenCalledWith('pong', { t: 123456 });

    // 2. Mute rejects invalid/huge userIds & caps list at 200
    handlers.get('mute')!(cMute, { userId: 'bad id with spaces!!!', muted: true });
    const muteData = (room as unknown as { data: Map<string, { session: { muted: string[] } }> }).data.get(
      'sess_mute',
    )!;
    expect(muteData.session.muted).toHaveLength(0);
    // Pre-fill 200 valid muted entries and ensure 201st is rejected
    for (let i = 0; i < 200; i++) muteData.session.muted.push(`user_${i}`);
    handlers.get('mute')!(cMute, { userId: 'user_201', muted: true });
    expect(muteData.session.muted).toHaveLength(200);

    // 3. Chat duplicate/burst spam escalates to Strike 3 -> Redis temp mute (`sec:mute:user:u_spam`)
    handlers.get('chat')!(cSpam, { text: 'Hello world' });
    // Repeated spam within burst/duplicate window triggers strikes synchronously (zero async TOCTOU!)
    handlers.get('chat')!(cSpam, { text: 'Hello world' });
    handlers.get('chat')!(cSpam, { text: 'Hello world' });
    handlers.get('chat')!(cSpam, { text: 'Hello world' });
    await Promise.resolve();
    expect(kv.has('sec:mute:user:u_spam')).toBe(true);
    expect(zadd).toHaveBeenCalledWith(SEC_KEYS.muteIndexUsers, expect.any(Number), 'u_spam');
    expect(cSpam.send).toHaveBeenCalledWith(
      'security:cooldown',
      expect.objectContaining({ kind: 'muted', bucket: 'ws.chat' }),
    );

    // 4. Emote flood escalates to 4029 ws_flood kick and reports telemetry event to API without Redis double-write
    for (let i = 0; i < 8; i++) {
      handlers.get('emote')!(cPing, { emote: 'wave' });
    }
    expect(cPing.leave).toHaveBeenCalledWith(WS_CLOSE.WS_FLOOD, expect.stringContaining('ws_flood'));
    expect(reportSecurityEvent).toHaveBeenCalled();
    expect(lpush).not.toHaveBeenCalled();
    expect(hincrby).not.toHaveBeenCalled();
  });

  it('DEF-1 & DEF-2: writes mute/block indexes as ZSETs scored by expiresAtMs and falls back to Redis only when API fails', async () => {
    const zadd = vi.fn(async () => 1);
    const sadd = vi.fn(async () => 1);
    const set = vi.fn(async () => 'OK');
    const publish = vi.fn(async () => 1);
    const lpush = vi.fn(async () => 1);
    const ltrim = vi.fn(async () => 'OK');
    const hincrby = vi.fn(async () => 1);
    const expire = vi.fn(async () => 1);
    const redis = { set, zadd, sadd, publish, lpush, ltrim, hincrby, expire } as unknown as Redis;

    const now = Date.now();
    await applyTempMute(redis, 'u1', 60, 'Spam');
    await applyTempBlock(redis, 'ip', '203.0.113.5', 300, 'Flood');
    await applyTempBlock(redis, 'user', 'u2', 120, 'Abuse');

    expect(sadd).not.toHaveBeenCalled();
    expect(zadd).toHaveBeenCalledWith(SEC_KEYS.muteIndexUsers, now + 60_000, 'u1');
    expect(zadd).toHaveBeenCalledWith(SEC_KEYS.blockIndexIps, now + 300_000, '203.0.113.5');
    expect(zadd).toHaveBeenCalledWith(SEC_KEYS.blockIndexUsers, now + 120_000, 'u2');

    // When API succeeds, direct Redis event/stats write is NOT executed (no duplicate telemetry)
    const okApi = { reportSecurityEvent: vi.fn().mockResolvedValue({ ok: true }) } as unknown as ApiClient;
    reportRealtimeSecurityEvent(
      { api: okApi, redis },
      { category: 'ws_flood', severity: 'high', action: 'kick_ws_flood', bucket: 'ws.chat', room: 'town' },
    );
    await Promise.resolve();
    expect(okApi.reportSecurityEvent).toHaveBeenCalledTimes(1);
    expect(lpush).not.toHaveBeenCalled();
    expect(hincrby).not.toHaveBeenCalled();

    // When API rejects, direct Redis fallback fires cleanly so telemetry is preserved
    const failApi = {
      reportSecurityEvent: vi.fn().mockRejectedValue(new Error('api offline')),
    } as unknown as ApiClient;
    reportRealtimeSecurityEvent(
      { api: failApi, redis },
      { category: 'anti_cheat', severity: 'high', action: 'reject_teleport_spawn', room: 'town' },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(lpush).toHaveBeenCalledWith(SEC_KEYS.eventsRecent, expect.any(String));
    expect(hincrby).toHaveBeenCalledWith(expect.stringMatching(/^sec:stats:min:\d+$/), 'antiCheatAlerts', 1);
  });
});
