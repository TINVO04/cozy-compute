import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { matchMaker } from '@colyseus/core';
import { WebSocketTransport, type TransportOptions } from '@colyseus/ws-transport';
import type { Redis } from 'ioredis';

export interface TrackedSocketLike {
  close(code?: number, reason?: string): void;
  terminate(): void;
  once(event: 'close' | 'error', listener: () => void): unknown;
}

export interface VerifyClientInfo {
  origin: string;
  secure: boolean;
  req: IncomingMessage;
}

export type VerifyClientCallback = (
  result: boolean,
  code?: number,
  name?: string,
  headers?: Record<string, string>,
) => void;

export type VerifyClientFn = (info: VerifyClientInfo, cb: VerifyClientCallback) => void;
import type { ApiClient } from '../api.js';
import {
  getSecurityConfig,
  isAllowedOrigin,
  isLoopbackIp,
  isPrivateOrUniqueLocalIp,
  normalizeIp,
  resolveClientIp,
  WS_CLOSE,
  type SecurityConfig,
} from './config.js';
import {
  checkIpBlocked,
  recordStrikeAndMaybeBlock,
  remainingSeconds,
  reportRealtimeSecurityEvent,
} from './redis-security.js';

export interface ActiveUserSession {
  roomId: string;
  sessionId: string;
  kick: () => void;
}

interface SlidingCounter {
  count: number;
  windowStart: number;
}

const MAX_TRACKED_IPS = 50_000;
const WS_PATH_RE = /^\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/;
const DANGEROUS_JSON_KEY_RE = /"(?:__proto__|constructor|prototype)"\s*:/;

export class ConnectionRegistry {
  private readonly ipSockets = new Map<string, Set<TrackedSocketLike>>();
  private readonly userSessions = new Map<string, Map<string, ActiveUserSession>>();
  private readonly httpCounters = new Map<string, SlidingCounter>();
  private readonly wsUpgradeCounters = new Map<string, SlidingCounter>();

  private consumeWindow(
    map: Map<string, SlidingCounter>,
    ip: string,
    maxPerWindow: number,
    windowMs: number,
    now = Date.now(),
  ): { ok: boolean; remaining: number; retryAfterSec: number; resetEpochSec: number } {
    if (map.size >= MAX_TRACKED_IPS && !map.has(ip)) {
      // Evict oldest expired entries or oldest key to keep memory strictly bounded under botnet flood.
      for (const [k, v] of map) {
        if (now - v.windowStart >= windowMs) map.delete(k);
        if (map.size < MAX_TRACKED_IPS * 0.8) break;
      }
      if (map.size >= MAX_TRACKED_IPS) {
        const oldestKey = map.keys().next().value;
        if (oldestKey !== undefined) map.delete(oldestKey);
      }
    }
    let entry = map.get(ip);
    if (!entry || now - entry.windowStart >= windowMs) {
      entry = { count: 0, windowStart: now };
      map.set(ip, entry);
    }
    const resetMs = entry.windowStart + windowMs;
    const resetEpochSec = Math.ceil(resetMs / 1000);
    if (entry.count >= maxPerWindow) {
      return {
        ok: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((resetMs - now) / 1000)),
        resetEpochSec,
      };
    }
    entry.count++;
    return {
      ok: true,
      remaining: Math.max(0, maxPerWindow - entry.count),
      retryAfterSec: 0,
      resetEpochSec,
    };
  }

  checkHttpMatchmake(ip: string, cfg: SecurityConfig = getSecurityConfig(), now = Date.now()) {
    return this.consumeWindow(
      this.httpCounters,
      ip,
      cfg.httpMatchmakeMaxPerWindow,
      cfg.httpMatchmakeWindowMs,
      now,
    );
  }

  checkWsUpgrade(
    ip: string,
    currentCcu: number,
    cfg: SecurityConfig = getSecurityConfig(),
    now = Date.now(),
  ) {
    if (currentCcu >= cfg.maxRealtimeCcu) {
      return { ok: false as const, status: 503, reason: 'server_capacity', retryAfterSec: 5 };
    }
    const openForIp = this.ipSockets.get(ip)?.size ?? 0;
    if (openForIp >= cfg.maxWsPerIp) {
      return { ok: false as const, status: 429, reason: 'ip_connection_limit', retryAfterSec: 10 };
    }
    const rate = this.consumeWindow(
      this.wsUpgradeCounters,
      ip,
      cfg.wsUpgradeMaxPerWindow,
      cfg.wsUpgradeWindowMs,
      now,
    );
    if (!rate.ok) {
      return {
        ok: false as const,
        status: 429,
        reason: 'ws_upgrade_flood',
        retryAfterSec: rate.retryAfterSec,
      };
    }
    return { ok: true as const, status: 200, reason: '', retryAfterSec: 0 };
  }

  trackSocket(ip: string, ws: TrackedSocketLike) {
    let set = this.ipSockets.get(ip);
    if (!set) {
      set = new Set();
      this.ipSockets.set(ip, set);
    }
    set.add(ws);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      const cur = this.ipSockets.get(ip);
      if (!cur) return;
      cur.delete(ws);
      if (cur.size === 0) this.ipSockets.delete(ip);
    };
    ws.once('close', release);
    ws.once('error', release);
  }

  getSocketCountForIp(ip: string): number {
    return this.ipSockets.get(ip)?.size ?? 0;
  }

  kickIp(ip: string, reason = 'IP blocked'): number {
    const norm = normalizeIp(ip);
    const set = this.ipSockets.get(norm);
    if (!set) return 0;
    let kicked = 0;
    for (const ws of [...set]) {
      try {
        ws.close(WS_CLOSE.BLOCKED, reason);
        kicked++;
      } catch {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      }
    }
    return kicked;
  }

  registerUserSession(userId: string, session: ActiveUserSession, cfg: SecurityConfig = getSecurityConfig()) {
    let sessions = this.userSessions.get(userId);
    if (!sessions) {
      sessions = new Map();
      this.userSessions.set(userId, sessions);
    }
    const key = `${session.roomId}:${session.sessionId}`;
    sessions.set(key, session);

    // Enforce global cross-room max concurrent sessions per account by evicting oldest sessions.
    while (sessions.size > cfg.maxWsPerUser) {
      const oldest = sessions.entries().next().value as [string, ActiveUserSession] | undefined;
      if (!oldest) break;
      const [oldKey, oldSession] = oldest;
      if (oldKey === key) break;
      sessions.delete(oldKey);
      try {
        oldSession.kick();
      } catch {
        // ignore
      }
    }
  }

  unregisterUserSession(userId: string, roomId: string, sessionId: string) {
    const sessions = this.userSessions.get(userId);
    if (!sessions) return;
    sessions.delete(`${roomId}:${sessionId}`);
    if (sessions.size === 0) this.userSessions.delete(userId);
  }

  getUserSessionCount(userId: string): number {
    return this.userSessions.get(userId)?.size ?? 0;
  }

  reset() {
    this.ipSockets.clear();
    this.userSessions.clear();
    this.httpCounters.clear();
    this.wsUpgradeCounters.clear();
  }
}

let sharedRegistry = new ConnectionRegistry();

export function getConnectionRegistry(): ConnectionRegistry {
  return sharedRegistry;
}

export function setConnectionRegistry(registry: ConnectionRegistry) {
  sharedRegistry = registry;
}

export function timingSafeSecretMatch(given: string | undefined, expected: string): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isAuthorizedMetricsRequest(
  req: IncomingMessage,
  internalSecret: string | undefined,
): boolean {
  const header = req.headers['x-internal-secret'];
  const given = Array.isArray(header) ? header[0] : header;
  if (internalSecret && timingSafeSecretMatch(given, internalSecret)) {
    return true;
  }
  // Never trust spoofable X-Forwarded-For here: inspect raw TCP peer only.
  const remote = normalizeIp(req.socket?.remoteAddress);
  const hasForwarded = Boolean(req.headers['x-forwarded-for'] || req.headers['x-real-ip']);
  if (!hasForwarded && (isLoopbackIp(remote) || isPrivateOrUniqueLocalIp(remote))) {
    return true;
  }
  return false;
}

export function configureColyseusMatchMaker(cfg: SecurityConfig = getSecurityConfig()) {
  // Restrict exposed HTTP matchmake verbs strictly to what the client uses.
  matchMaker.controller.exposedMethods = ['joinOrCreate', 'reconnect'];
  (
    matchMaker.controller as unknown as { DEFAULT_CORS_HEADERS: Record<string, string> }
  ).DEFAULT_CORS_HEADERS = {
    'Access-Control-Allow-Headers': 'Origin, X-Requested-With, Content-Type, Accept, Authorization',
    'Access-Control-Allow-Methods': 'OPTIONS, POST',
    'Access-Control-Expose-Headers':
      'Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
  matchMaker.controller.getCorsHeaders = (req: IncomingMessage): Record<string, string> => {
    const rawOrigin = req?.headers?.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (origin && isAllowedOrigin(origin, cfg)) {
      return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
      };
    }
    return {};
  };
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

export interface HttpGuardOptions {
  redis?: Redis;
  api?: ApiClient;
  registry?: ConnectionRegistry;
  config?: SecurityConfig;
  internalSecret?: string;
  getRoomCount?: () => number;
  getCcu?: () => number;
}

/**
 * Wraps the HTTP server's existing request listeners (including Colyseus's matchmaker route)
 * so Origin checks, IP blocklists, rate limits, global caps, and a hard 4 KB POST body cap
 * run BEFORE Colyseus buffers request data or creates rooms.
 */
export function installHttpSecurityGuard(httpServer: HttpServer, opts: HttpGuardOptions = {}) {
  const cfg = opts.config ?? getSecurityConfig();
  const registry = opts.registry ?? getConnectionRegistry();
  const getRoomCount = opts.getRoomCount ?? (() => matchMaker.stats.local.roomCount);
  const getCcu = opts.getCcu ?? (() => matchMaker.stats.local.ccu);

  // Harden Node HTTP server against Slowloris & connection exhaustion.
  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 15_000;
  httpServer.keepAliveTimeout = 5_000;
  httpServer.maxConnections = Math.max(cfg.maxRealtimeCcu * 2, 1000);

  const downstream = httpServer.listeners('request').slice(0) as Array<
    (req: IncomingMessage, res: ServerResponse) => void
  >;
  httpServer.removeAllListeners('request');

  const forward = (req: IncomingMessage, res: ServerResponse) => {
    for (const fn of downstream) {
      fn.call(httpServer, req, res);
    }
  };

  httpServer.on('request', (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const url = req.url ?? '/';

    // Protect /metrics with constant-time secret or direct internal TCP peer.
    if (url === '/metrics' || url.startsWith('/metrics?')) {
      if (!isAuthorizedMetricsRequest(req, opts.internalSecret)) {
        res.writeHead(404);
        res.end();
        return;
      }
      forward(req, res);
      return;
    }

    const isMatchmake = url.includes(`/${matchMaker.controller.matchmakeRoute}`);
    if (!isMatchmake) {
      forward(req, res);
      return;
    }

    const rawOrigin = req.headers.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (origin && !isAllowedOrigin(origin, cfg)) {
      const ip = resolveClientIp(req, cfg);
      reportRealtimeSecurityEvent(
        { api: opts.api, redis: opts.redis },
        {
          category: 'origin_denied',
          severity: 'medium',
          action: 'reject_http',
          ip,
          room: 'matchmake',
          bucket: 'ws.connect',
          detail: { origin },
        },
      );
      sendJson(res, 403, {
        error: { code: 'origin_forbidden', message: 'Origin is not allowed.' },
      });
      return;
    }

    const corsHeaders: Record<string, string> = {
      ...(matchMaker.controller.DEFAULT_CORS_HEADERS as Record<string, string>),
      ...(origin && isAllowedOrigin(origin, cfg)
        ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' }
        : {}),
    };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      sendJson(
        res,
        405,
        { error: { code: 'method_not_allowed', message: 'Method not allowed.' } },
        corsHeaders,
      );
      return;
    }

    // Reject oversized Content-Length immediately before reading any body bytes.
    const declaredLen = Number(req.headers['content-length']);
    if (Number.isFinite(declaredLen) && declaredLen > cfg.maxHttpMatchmakeBodyBytes) {
      sendJson(
        res,
        413,
        { error: { code: 'payload_too_large', message: 'Matchmaking payload too large.' } },
        corsHeaders,
      );
      req.resume();
      return;
    }

    const clientIp = resolveClientIp(req, cfg);
    // Normalize forwarded headers so Colyseus authContext.ip reflects trusted resolved IP.
    req.headers['x-real-ip'] = clientIp;
    req.headers['x-forwarded-for'] = clientIp;

    const rate = registry.checkHttpMatchmake(clientIp, cfg);
    const rlHeaders: Record<string, string> = {
      ...corsHeaders,
      'X-RateLimit-Limit': String(cfg.httpMatchmakeMaxPerWindow),
      'X-RateLimit-Remaining': String(rate.remaining),
      'X-RateLimit-Reset': String(rate.resetEpochSec),
    };

    if (!rate.ok) {
      void recordStrikeAndMaybeBlock(opts.redis, {
        targetType: 'ip',
        target: clientIp,
        reason: 'HTTP matchmaking flood',
        autoBlockThreshold: 6,
        blockDurationSec: 300,
        disableAutoBan: cfg.disableAutoBan,
      });
      reportRealtimeSecurityEvent(
        { api: opts.api, redis: opts.redis },
        {
          category: 'rate_limit',
          severity: 'medium',
          action: 'reject_http',
          ip: clientIp,
          room: 'matchmake',
          bucket: 'ws.connect',
          detail: { path: url, retryAfterSec: rate.retryAfterSec },
        },
      );
      sendJson(
        res,
        429,
        {
          error: {
            code: 'rate_limited',
            message: 'Quá nhiều yêu cầu kết nối. Vui lòng thử lại sau ít giây.',
            retryAfterSec: rate.retryAfterSec,
            details: { retryAfterSec: rate.retryAfterSec, bucket: 'ws.connect' },
          },
        },
        { ...rlHeaders, 'Retry-After': String(rate.retryAfterSec) },
      );
      req.resume();
      return;
    }

    if (getCcu() >= cfg.maxRealtimeCcu || getRoomCount() >= cfg.maxRealtimeRooms) {
      sendJson(
        res,
        503,
        {
          error: {
            code: 'server_capacity',
            message: 'Máy chủ đang quá tải, vui lòng thử lại sau.',
            retryAfterSec: 5,
          },
        },
        { ...rlHeaders, 'Retry-After': '5' },
      );
      req.resume();
      return;
    }

    // Buffer bounded body asynchronously while checking Redis IP blocklist so Colyseus
    // receives a safe, size-verified payload (preventing unbounded chunk buffering OOM).
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let aborted = false;

    const onData = (chunk: Buffer | string) => {
      if (aborted) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > cfg.maxHttpMatchmakeBodyBytes) {
        aborted = true;
        req.removeListener('data', onData);
        reportRealtimeSecurityEvent(
          { api: opts.api, redis: opts.redis },
          {
            category: 'ws_flood',
            severity: 'high',
            action: 'reject_payload',
            ip: clientIp,
            room: 'matchmake',
            bucket: 'ws.connect',
            detail: { bytes: totalBytes, max: cfg.maxHttpMatchmakeBodyBytes },
          },
        );
        sendJson(
          res,
          413,
          { error: { code: 'payload_too_large', message: 'Matchmaking payload too large.' } },
          rlHeaders,
        );
        req.destroy();
        return;
      }
      chunks.push(buf);
    };

    req.on('data', onData);
    req.once('end', () => {
      if (aborted) return;
      const bodyBuf = Buffer.concat(chunks);
      const bodyStr = bodyBuf.toString('utf8');
      if (bodyStr && DANGEROUS_JSON_KEY_RE.test(bodyStr)) {
        sendJson(
          res,
          400,
          { error: { code: 'invalid_payload', message: 'Invalid matchmaking payload.' } },
          rlHeaders,
        );
        return;
      }

      void checkIpBlocked(opts.redis, clientIp)
        .then((blocked) => {
          if (blocked) {
            const retryAfterSec = remainingSeconds(blocked);
            sendJson(
              res,
              403,
              {
                error: {
                  code: 'ip_blocked',
                  message: 'IP của bạn đang tạm thời bị chặn kết nối.',
                  retryAfterSec,
                  details: { retryAfterSec, reason: blocked.reason },
                },
              },
              { ...rlHeaders, 'Retry-After': String(retryAfterSec) },
            );
            return;
          }

          // Replay the verified bounded body to Colyseus's handleMatchMakeRequest listener.
          forward(req, res);
          queueMicrotask(() => {
            if (bodyBuf.byteLength > 0) req.emit('data', bodyBuf);
            req.emit('end');
          });
        })
        .catch(() => {
          forward(req, res);
          queueMicrotask(() => {
            if (bodyBuf.byteLength > 0) req.emit('data', bodyBuf);
            req.emit('end');
          });
        });
    });
  });
}

export interface VerifyClientOptions {
  redis?: Redis;
  api?: ApiClient;
  registry?: ConnectionRegistry;
  config?: SecurityConfig;
  getCcu?: () => number;
}

export function createVerifyClient(opts: VerifyClientOptions = {}): VerifyClientFn {
  const cfg = opts.config ?? getSecurityConfig();
  const registry = opts.registry ?? getConnectionRegistry();
  const getCcu = opts.getCcu ?? (() => matchMaker.stats.local.ccu);

  return (info: VerifyClientInfo, cb: VerifyClientCallback) => {
    const req = info.req;
    const ip = resolveClientIp(req, cfg);
    // Normalize headers so Colyseus WebSocketTransport.onConnection sees the trusted resolved IP.
    req.headers['x-real-ip'] = ip;
    req.headers['x-forwarded-for'] = ip;

    const rawOrigin =
      info.origin || (Array.isArray(req.headers.origin) ? req.headers.origin[0] : req.headers.origin);
    if (!isAllowedOrigin(rawOrigin, cfg)) {
      reportRealtimeSecurityEvent(
        { api: opts.api, redis: opts.redis },
        {
          category: 'origin_denied',
          severity: 'medium',
          action: 'reject_ws',
          ip,
          room: 'ws_upgrade',
          bucket: 'ws.connect',
          detail: { origin: rawOrigin ?? '' },
        },
      );
      cb(false, 403, 'Origin not allowed');
      return;
    }

    // Validate Colyseus WS upgrade URL structure before allocating socket/client state.
    try {
      const parsed = new URL(`ws://server${req.url ?? '/'}`);
      const sessionId = parsed.searchParams.get('sessionId');
      if (!WS_PATH_RE.test(parsed.pathname) || !sessionId || sessionId.length > 64) {
        cb(false, 400, 'Invalid WebSocket upgrade path');
        return;
      }
    } catch {
      cb(false, 400, 'Malformed upgrade URL');
      return;
    }

    const decision = registry.checkWsUpgrade(ip, getCcu(), cfg);
    if (!decision.ok) {
      reportRealtimeSecurityEvent(
        { api: opts.api, redis: opts.redis },
        {
          category: 'ws_flood',
          severity: 'high',
          action: 'reject_ws',
          ip,
          room: 'ws_upgrade',
          bucket: 'ws.connect',
          detail: { reason: decision.reason, retryAfterSec: decision.retryAfterSec },
        },
      );
      cb(false, decision.status, decision.reason, {
        'Retry-After': String(decision.retryAfterSec),
      });
      return;
    }

    void checkIpBlocked(opts.redis, ip)
      .then((blocked) => {
        if (blocked) {
          cb(false, 403, 'IP blocked', {
            'Retry-After': String(remainingSeconds(blocked)),
          });
          return;
        }
        cb(true);
      })
      .catch(() => cb(true));
  };
}

/**
 * WebSocketTransport subclass that wires per-IP socket tracking & live IP-kick enforcement
 * directly onto the protected `wss` instance without touching private/protected internals externally.
 */
export class HardenedWebSocketTransport extends WebSocketTransport {
  constructor(
    options: TransportOptions,
    registry: ConnectionRegistry = getConnectionRegistry(),
    config: SecurityConfig = getSecurityConfig(),
  ) {
    super(options);
    this.wss.on('connection', (ws: TrackedSocketLike, req: IncomingMessage) => {
      const ip = resolveClientIp(req, config);
      registry.trackSocket(ip, ws);
    });
  }
}
