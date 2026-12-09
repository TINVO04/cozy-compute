import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room } from 'colyseus.js';
import { DEFAULT_APPEARANCE } from '@cozy/game-data';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api.js';
import { ApartmentRoom } from '../rooms/apartment.js';
import { setDeps } from '../rooms/base.js';
import { UniversityRoom } from '../rooms/university.js';
import { MartialRoom } from '../rooms/martial.js';
import { TownRoom } from '../rooms/town.js';
import type { RoomState } from '../schema.js';
import {
  isAllowedOrigin,
  loadSecurityConfig,
  resolveClientIp,
  setSecurityConfig,
  WS_CLOSE,
} from './config.js';
import {
  configureColyseusMatchMaker,
  ConnectionRegistry,
  createVerifyClient,
  HardenedWebSocketTransport,
  installHttpSecurityGuard,
  setConnectionRegistry,
} from './transport.js';

function createMockRedis() {
  const kv = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const lists = new Map<string, string[]>();
  return {
    kv,
    sets,
    lists,
    get: vi.fn(async (k: string) => kv.get(k) ?? null),
    getdel: vi.fn(async (k: string) => {
      const v = kv.get(k) ?? null;
      kv.delete(k);
      return v;
    }),
    set: vi.fn(async (k: string, v: string) => {
      kv.set(k, v);
      return 'OK';
    }),
    del: vi.fn(async (k: string) => (kv.delete(k) ? 1 : 0)),
    incr: vi.fn(async (k: string) => {
      const next = Number(kv.get(k) ?? '0') + 1;
      kv.set(k, String(next));
      return next;
    }),
    expire: vi.fn(async () => 1),
    hset: vi.fn(async () => 1),
    hdel: vi.fn(async () => 1),
    hincrby: vi.fn(async () => 1),
    sadd: vi.fn(async (k: string, v: string) => {
      let s = sets.get(k);
      if (!s) {
        s = new Set();
        sets.set(k, s);
      }
      s.add(v);
      return 1;
    }),
    zadd: vi.fn(async (k: string, _score: number, v: string) => {
      let s = sets.get(k);
      if (!s) {
        s = new Set();
        sets.set(k, s);
      }
      s.add(v);
      return 1;
    }),
    smembers: vi.fn(async (k: string) => [...(sets.get(k) ?? [])]),
    lpush: vi.fn(async (k: string, v: string) => {
      const l = lists.get(k) ?? [];
      l.unshift(v);
      lists.set(k, l);
      return l.length;
    }),
    ltrim: vi.fn(async (k: string, start: number, stop: number) => {
      const l = lists.get(k) ?? [];
      lists.set(k, l.slice(start, stop + 1));
      return 'OK';
    }),
    publish: vi.fn(async () => 1),
  };
}

describe('transport security: IP resolution, Origin validation, HTTP matchmake shield & live WS enforcement', () => {
  const originalExposedMethods = [...matchMaker.controller.exposedMethods];
  const originalDefaultCors = { ...matchMaker.controller.DEFAULT_CORS_HEADERS };
  const originalGetCorsHeaders = matchMaker.controller.getCorsHeaders;

  beforeEach(() => {
    setSecurityConfig(null);
    setConnectionRegistry(new ConnectionRegistry());
  });

  afterEach(() => {
    matchMaker.controller.exposedMethods = [...originalExposedMethods];
    matchMaker.controller.DEFAULT_CORS_HEADERS = { ...originalDefaultCors };
    matchMaker.controller.getCorsHeaders = originalGetCorsHeaders;
    setSecurityConfig(null);
    setConnectionRegistry(new ConnectionRegistry());
    vi.restoreAllMocks();
  });

  it('ignores spoofed X-Forwarded-For/CF headers from untrusted peers and honors trusted proxies', () => {
    const prodCfg = loadSecurityConfig({
      NODE_ENV: 'production',
      TRUST_PROXY: 'loopback,uniquelocal',
      TRUST_CLOUDFLARE_HEADERS: 'true',
    });

    // Direct internet attacker trying to spoof loopback or random IP
    const directSpoof = resolveClientIp(
      {
        socket: { remoteAddress: '203.0.113.55' },
        headers: {
          'x-forwarded-for': '127.0.0.1',
          'x-real-ip': '10.0.0.1',
          'cf-connecting-ip': '198.51.100.7',
        },
      },
      prodCfg,
    );
    expect(directSpoof).toBe('203.0.113.55');

    // Legitimate traffic arriving via Caddy inside Docker private network with CF header
    const viaCaddyCf = resolveClientIp(
      {
        socket: { remoteAddress: '::ffff:172.18.0.2' },
        headers: {
          'cf-connecting-ip': '198.51.100.42',
          'x-forwarded-for': '1.2.3.4, 198.51.100.42',
        },
      },
      prodCfg,
    );
    expect(viaCaddyCf).toBe('198.51.100.42');

    // Trusted proxy without CF headers: picks rightmost untrusted hop (resists client-prepended fake XFF)
    const noCfCfg = loadSecurityConfig({
      NODE_ENV: 'production',
      TRUST_PROXY: 'loopback,uniquelocal',
      TRUST_CLOUDFLARE_HEADERS: 'false',
    });
    const viaXff = resolveClientIp(
      {
        socket: { remoteAddress: '127.0.0.1' },
        headers: {
          'x-forwarded-for': '6.6.6.6, 198.51.100.99, 172.18.0.5',
        },
      },
      noCfCfg,
    );
    expect(viaXff).toBe('198.51.100.99');
  });

  it('enforces strict Origin allowlist in production (blocking CSWSH) while permitting Tauri desktop', () => {
    const prodCfg = loadSecurityConfig({
      NODE_ENV: 'production',
      ALLOWED_ORIGINS: 'https://play.devtizo.vip',
    });
    expect(isAllowedOrigin('https://play.devtizo.vip', prodCfg)).toBe(true);
    expect(isAllowedOrigin('tauri://localhost', prodCfg)).toBe(true);
    expect(isAllowedOrigin('https://tauri.localhost', prodCfg)).toBe(true);
    expect(isAllowedOrigin('https://evil.example', prodCfg)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', prodCfg)).toBe(false);
  });

  it('blocks unauth room creation, oversized bodies (413), bad Origin (403), XFF spoofing, IP blocks, and kick-reconnect bypass on live WS server', async () => {
    const mockRedis = createMockRedis();
    const apartmentSpy = vi.fn().mockResolvedValue({ allowed: false, ownerName: 'Victim', objects: [] });
    const reportEventSpy = vi.fn().mockResolvedValue({ ok: true });
    const sessionSpy = vi.fn(async (token: string) => {
      if (!token.startsWith('valid-')) throw new Error('Invalid session');
      const uid = token.replace('valid-', '');
      return {
        userId: uid,
        role: 'player',
        displayName: uid,
        statusText: '',
        fame: 0,
        appearance: { ...DEFAULT_APPEARANCE },
        muted: [],
      };
    });

    setDeps({
      api: {
        session: sessionSpy,
        apartment: apartmentSpy,
        reportSecurityEvent: reportEventSpy,
      } as unknown as ApiClient,
      redis: mockRedis as unknown as Redis,
    });

    const cfg = loadSecurityConfig({
      NODE_ENV: 'production',
      ALLOWED_ORIGINS: 'https://play.devtizo.vip',
      TRUST_PROXY: 'false', // Direct connection: ignore any spoofed X-Forwarded-For
      MAX_WS_PER_IP: '2',
      MAX_WS_PER_USER: '1',
      HTTP_MATCHMAKE_RATE_LIMIT: '15',
      MAX_HTTP_MATCHMAKE_BODY_BYTES: '4096',
    });
    setSecurityConfig(cfg);
    const registry = new ConnectionRegistry();
    setConnectionRegistry(registry);

    const internalSecret = 'test-internal-secret-32-chars-minimum';
    const http = createServer((req: IncomingMessage, res) => {
      if (req.url === '/healthz') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.url === '/metrics') {
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end('cozy_realtime_rooms 0\n');
        return;
      }
      res.writeHead(404);
      res.end();
    });

    configureColyseusMatchMaker(cfg);
    const transport = new HardenedWebSocketTransport(
      {
        server: http,
        maxPayload: cfg.maxPayloadBytes,
        perMessageDeflate: false,
        verifyClient: createVerifyClient({
          redis: mockRedis as unknown as Redis,
          api: { reportSecurityEvent: reportEventSpy } as unknown as ApiClient,
          registry,
          config: cfg,
        }),
      },
      registry,
      cfg,
    );
    const server = new Server({
      transport,
      greet: false,
      gracefullyShutdown: false,
    });
    installHttpSecurityGuard(http, {
      redis: mockRedis as unknown as Redis,
      api: { reportSecurityEvent: reportEventSpy } as unknown as ApiClient,
      registry,
      config: cfg,
      internalSecret,
    });

    server.define('town', TownRoom);
    server.define('university', UniversityRoom);
    server.define('martial', MartialRoom);
    server.define('apartment', ApartmentRoom).filterBy(['ownerId']);

    const rooms: Room<RoomState>[] = [];
    try {
      await server.listen(0, '127.0.0.1');
      const port = (http.address() as AddressInfo).port;
      const baseHttp = `http://127.0.0.1:${port}`;
      const baseWs = `ws://127.0.0.1:${port}`;

      // 1. /metrics rejects spoofed X-Forwarded-For: 127.0.0.1 and accepts valid x-internal-secret
      const spoofMetrics = await fetch(`${baseHttp}/metrics`, {
        headers: { 'x-forwarded-for': '127.0.0.1' },
      });
      expect(spoofMetrics.status).toBe(404);
      const authedMetrics = await fetch(`${baseHttp}/metrics`, {
        headers: { 'x-internal-secret': internalSecret },
      });
      expect(authedMetrics.status).toBe(200);

      // 2. Disallowed Origin rejected with 403 and no CORS reflection
      const badOriginRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/town`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({ token: 'valid-u1' }),
      });
      expect(badOriginRes.status).toBe(403);
      expect(badOriginRes.headers.get('access-control-allow-origin')).toBeNull();

      // 3. Oversized HTTP matchmake body rejected with 413 BEFORE Colyseus buffers it
      const hugeRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/town`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'valid-u1', pad: 'x'.repeat(5000) }),
      });
      expect(hugeRes.status).toBe(413);

      // 4. JSON prototype pollution payload rejected with 400
      const protoRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/town`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"token":"valid-u1","__proto__":{"polluted":true}}',
      });
      expect(protoRes.status).toBe(400);

      // 5. `POST /matchmake/create/martial` rejected because `create` is removed from exposedMethods
      const createRes = await fetch(`${baseHttp}/matchmake/create/martial`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      const createJson = (await createRes.json()) as { error?: string };
      expect(createJson.error).toContain('invalid method');
      expect(matchMaker.stats.local.roomCount).toBe(0);

      // 6. Unauthenticated joinOrCreate on ApartmentRoom fails in static onAuth BEFORE onCreate/DB query
      const unauthAptRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/apartment`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'bogus', ownerId: 'victim-123' }),
      });
      const unauthAptJson = (await unauthAptRes.json()) as { error?: string };
      expect(unauthAptJson.error).toBeTruthy();
      expect(apartmentSpy).not.toHaveBeenCalled();
      expect(matchMaker.stats.local.roomCount).toBe(0);

      // 7. Valid client joins UniversityRoom, gets kicked (4003 suspended), and CANNOT bypass ban via reconnect()!
      const c1 = new Client(baseWs);
      const r1 = await c1.joinOrCreate<RoomState>('university', { token: 'valid-alice' });
      rooms.push(r1);
      const reconnectToken = r1.reconnectionToken;
      const closed = new Promise<number>((resolve) => r1.onLeave((code) => resolve(code)));

      const localRoom = matchMaker.getLocalRoomById(r1.roomId) as UniversityRoom;
      localRoom.kick('alice', 'suspended');
      const closeCode = await closed;
      expect(closeCode).toBe(WS_CLOSE.SUSPENDED);
      rooms.pop();

      // Attempting reconnect with previously valid token MUST FAIL (closes RT-07)
      await expect(c1.reconnect(reconnectToken)).rejects.toThrow();

      // 8. Multi-room single-account cap (maxWsPerUser = 1): opening a 2nd room kicks the 1st with 4001
      const rMulti1 = await new Client(baseWs).joinOrCreate<RoomState>('university', {
        token: 'valid-multi',
      });
      const evictedCode = new Promise<number>((resolve) => rMulti1.onLeave((code) => resolve(code)));
      const rMulti2 = await new Client(baseWs).joinOrCreate<RoomState>('town', { token: 'valid-multi' });
      expect(await evictedCode).toBe(WS_CLOSE.ANOTHER_TAB);
      await rMulti2.leave(true);

      // 9. Per-IP concurrent WS cap (maxWsPerIp = 2): 2 distinct users succeed, 3rd rejected
      const rA = await new Client(baseWs).joinOrCreate<RoomState>('university', { token: 'valid-userA' });
      rooms.push(rA);
      const rB = await new Client(baseWs).joinOrCreate<RoomState>('university', { token: 'valid-userB' });
      rooms.push(rB);
      await expect(
        new Client(baseWs).joinOrCreate<RoomState>('university', { token: 'valid-userC' }),
      ).rejects.toThrow();

      // 10. HTTP matchmake burst hits 429 + Retry-After + X-RateLimit-* (without XFF spoofing bypass)
      let saw429 = false;
      for (let i = 0; i < 20; i++) {
        const burstRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/university`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': `198.51.100.${i + 1}`, // spoofed rotating XFF MUST NOT bypass
          },
          body: JSON.stringify({ token: 'bogus' }),
        });
        if (burstRes.status === 429) {
          saw429 = true;
          expect(burstRes.headers.get('retry-after')).toBeTruthy();
          expect(burstRes.headers.get('x-ratelimit-limit')).toBe('15');
          const b = (await burstRes.json()) as { error: { code: string } };
          expect(b.error.code).toBe('rate_limited');
          break;
        }
      }
      expect(saw429).toBe(true);

      // 11. Redis IP blocklist immediately blocks HTTP matchmake with 403 ip_blocked (fresh registry window)
      registry.reset();
      mockRedis.kv.set(
        'sec:block:ip:127.0.0.1',
        JSON.stringify({
          id: 'blk1',
          targetType: 'ip',
          target: '127.0.0.1',
          reason: 'Flood detected',
          createdBy: 'admin',
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
        }),
      );
      const blockedRes = await fetch(`${baseHttp}/matchmake/joinOrCreate/company`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '8.8.8.8', // Spoofed header MUST NOT bypass block
        },
        body: JSON.stringify({ token: 'valid-userD' }),
      });
      expect(blockedRes.status).toBe(403);
      expect(blockedRes.headers.get('retry-after')).toBeTruthy();
      const blockedBody = (await blockedRes.json()) as { error: { code: string } };
      expect(blockedBody.error.code).toBe('ip_blocked');
    } finally {
      await Promise.all(rooms.map((r) => r.leave(true).catch(() => undefined)));
      await server.gracefullyShutdown(false);
    }
  }, 15000);
});
