import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { authHook, setArgon2MaxConcurrency } from './auth.js';
import type { AppContext } from './context.js';
import { AppError } from './errors.js';
import { metrics } from './metrics.js';
import { adminRoutes } from './routes/admin.js';
import { dntuHorrorRoutes } from './routes/dntu-horror.js';
import { farmRoutes } from './routes/farm.js';
import { horrorRoutes } from './routes/horror.js';
import { residentRoutes } from './routes/resident.js';
import { internalRoutes } from './routes/internal.js';
import { playerRoutes } from './routes/player.js';
import { weatherRoutes } from './routes/weather.js';
import {
  enforceIpNotBlocked,
  enforceRateLimit,
  enforceUserNotBlocked,
  resolveClientIp,
  type RateLimitRule,
} from './services/security.js';
import { isPrivateOrLoopbackIp, normalizeIp, timingSafeStringEqual } from './services/text-sanitize.js';

const SAFE_REQ_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

const PUBLIC_READ_PATHS = new Set([
  '/readyz',
  '/world/weather',
  '/activities/fishing/conditions',
  '/activities/fishing/species',
  '/activities/fishing/shadow-tiers',
  '/activities/fishing/species-shadows',
  '/activities/fishing/behavior',
  '/activities/fishing/mythic-event',
  '/horror/leaderboard',
  '/auth/config',
]);

function selectUserRouteRule(method: string, routeUrl: string): RateLimitRule | null {
  if (routeUrl.startsWith('/admin/')) {
    return { bucket: 'api.admin', max: 120, windowMs: 60_000 };
  }
  if (method === 'GET') return null;

  if (routeUrl === '/ai/keys/:id/rotate') {
    return { bucket: 'api.ai.rotate', max: 5, windowMs: 60_000 };
  }
  if (routeUrl === '/ai/mint' || routeUrl === '/ai/keys') {
    return { bucket: 'api.ai', max: 10, windowMs: 60_000 };
  }
  if (routeUrl === '/apartments/:ownerId/guestbook') {
    return { bucket: 'api.social.guestbook', max: 5, windowMs: 60_000 };
  }
  if (routeUrl === '/reports') {
    return { bucket: 'api.social.report', max: 5, windowMs: 10 * 60_000 };
  }
  if (routeUrl === '/api/party' || routeUrl.startsWith('/friends/') || routeUrl.startsWith('/mutes/')) {
    return { bucket: 'api.social', max: 25, windowMs: 60_000 };
  }
  if (routeUrl === '/api/farm/auth') {
    return { bucket: 'api.farm.auth', max: 6, windowMs: 60_000 };
  }
  if (routeUrl === '/api/farm/settings') {
    return { bucket: 'api.farm.settings', max: 6, windowMs: 60_000 };
  }
  if (routeUrl === '/api/farm/tractor/sweep') {
    return { bucket: 'api.farm.tractor.sweep', max: 30, windowMs: 60_000 };
  }
  if (routeUrl === '/api/farm/helpers/sync') {
    return { bucket: 'api.farm.helpers.sync', max: 15, windowMs: 60_000 };
  }
  if (routeUrl === '/player/send-verification-otp' || routeUrl === '/player/verify-email') {
    return { bucket: 'auth.otp', max: 5, windowMs: 60_000 };
  }
  if (
    routeUrl === '/shop/buy' ||
    routeUrl.startsWith('/backpack/fish/') ||
    routeUrl === '/backpack/ores' ||
    routeUrl.startsWith('/backpack/ores/') ||
    routeUrl.startsWith('/api/farm/shop/') ||
    routeUrl.startsWith('/api/farm/shipping/') ||
    routeUrl.startsWith('/api/farm/upgrades/') ||
    routeUrl.startsWith('/api/farm/warehouse/') ||
    routeUrl.startsWith('/api/farm/orders/') ||
    routeUrl.startsWith('/api/farm/artisan/') ||
    routeUrl.startsWith('/api/farm/tractor/') ||
    routeUrl.startsWith('/api/farm/helpers/') ||
    routeUrl.startsWith('/api/farm/market/') ||
    routeUrl === '/api/farm/plots/unlock' ||
    routeUrl === '/api/farm/zones/unlock' ||
    routeUrl === '/api/farm/animals/buy' ||
    routeUrl.startsWith('/daily/claim-') ||
    routeUrl.startsWith('/api/daily/claim-')
  ) {
    return { bucket: 'api.economy', max: 60, windowMs: 60_000 };
  }
  if (
    routeUrl.startsWith('/activities/') ||
    routeUrl.startsWith('/horror/') ||
    routeUrl.startsWith('/api/dntu-horror/')
  ) {
    return { bucket: 'api.activity', max: 45, windowMs: 60_000 };
  }
  return null;
}

export async function buildApp(
  ctx: Omit<AppContext, 'log'>,
  opts: { logger?: boolean } = {},
): Promise<{ app: FastifyInstance; ctx: AppContext }> {
  setArgon2MaxConcurrency(ctx.config.ARGON2_MAX_CONCURRENCY);

  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: ctx.config.LOG_LEVEL,
            redact: [
              'req.headers.authorization',
              'req.headers["x-internal-secret"]',
              'req.headers.cookie',
              'req.body.password',
              'req.body.otp',
              'req.body.apiKey',
              'req.body.farmToken',
            ],
          },
    genReqId: (req) => {
      const raw = req.headers['x-request-id'];
      return typeof raw === 'string' && SAFE_REQ_ID_RE.test(raw) ? raw : crypto.randomUUID();
    },
    trustProxy: ctx.config.trustProxy,
    bodyLimit: 64 * 1024,
    connectionTimeout: 10_000,
    requestTimeout: 30_000,
    keepAliveTimeout: 5_000,
    routerOptions: { maxParamLength: 100 },
    onProtoPoisoning: 'error',
    onConstructorPoisoning: 'error',
  });
  const full: AppContext = { ...ctx, log: app.log };

  const isOriginAllowed = (origin?: string): boolean => {
    if (!origin) return true;
    if (ctx.config.corsOrigins.includes(origin)) return true;
    if (ctx.config.NODE_ENV !== 'production' || ctx.config.ALLOW_LOOPBACK_ORIGINS) {
      try {
        const u = new URL(origin);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
        if (ctx.config.NODE_ENV !== 'production') {
          return host.endsWith('.local') || isPrivateOrLoopbackIp(host);
        }
        return false;
      } catch {
        return false;
      }
    }
    return false;
  };

  await app.register(cors, {
    origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
    credentials: false,
    allowedHeaders: ['content-type', 'authorization', 'idempotency-key', 'x-request-id'],
    exposedHeaders: [
      'Retry-After',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-Request-Id',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  });

  // Layer 1 (Pre-Auth): Resolve trusted IP, enforce IP blocklist, and apply per-IP anti-DDoS shield BEFORE DB auth.
  app.addHook('onRequest', async (req, reply) => {
    const ip = resolveClientIp(req, full.config);
    req.clientIp = ip;
    const pathOnly = req.url.split('?')[0] ?? req.url;
    if (pathOnly === '/healthz' || pathOnly === '/metrics' || pathOnly.startsWith('/internal/')) {
      return;
    }
    await enforceIpNotBlocked(full, reply, ip);
    await enforceRateLimit(full, reply, { bucket: 'api.ip.global', max: 240, windowMs: 60_000 }, ip, {
      ip,
      route: pathOnly,
    });
    if (req.method === 'GET' && PUBLIC_READ_PATHS.has(pathOnly)) {
      await enforceRateLimit(full, reply, { bucket: 'public.read', max: 90, windowMs: 60_000 }, ip, {
        ip,
        route: pathOnly,
      });
    }
  });

  // Session resolution runs AFTER Layer 1 anti-DDoS & IP block checks (backed by revoke-safe Redis cache).
  app.addHook('onRequest', authHook(ctx.db, ctx.redis));

  // Layer 2 (Post-Auth): Enforce User blocklist and per-user / route-tier rate limits.
  app.addHook('preHandler', async (req, reply) => {
    if (!req.user) return;
    const routeUrl = req.routeOptions.url ?? req.url.split('?')[0] ?? 'unknown';
    if (routeUrl === '/healthz' || routeUrl === '/metrics' || routeUrl.startsWith('/internal/')) {
      return;
    }
    const ip = req.clientIp ?? resolveClientIp(req, full.config);
    await enforceUserNotBlocked(full, reply, req.user.id);
    await enforceRateLimit(
      full,
      reply,
      { bucket: 'api.user.global', max: 180, windowMs: 60_000 },
      req.user.id,
      { ip, userId: req.user.id, route: routeUrl },
    );
    const tierRule = selectUserRouteRule(req.method, routeUrl);
    if (tierRule) {
      const key =
        tierRule.bucket === 'api.farm.auth' || tierRule.bucket === 'auth.otp'
          ? `${req.user.id}:${ip}`
          : req.user.id;
      await enforceRateLimit(full, reply, tierRule, key, {
        ip,
        userId: req.user.id,
        route: routeUrl,
      });
    }
  });

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    reply.header('referrer-policy', 'no-referrer');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    reply.header('cross-origin-resource-policy', 'same-site');
    reply.header('cache-control', 'no-store');
    if (ctx.config.NODE_ENV === 'production') {
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
  });
  app.addHook('onResponse', async (req, reply) => {
    metrics.inc('http_requests_total', {
      route: req.routeOptions.url ?? 'unknown',
      status: String(reply.statusCode),
    });
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      if (err.retryAfterSec !== undefined) {
        reply.header('retry-after', String(Math.max(1, Math.ceil(err.retryAfterSec))));
      }
      return reply.status(err.status).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.retryAfterSec !== undefined
            ? { retryAfterSec: Math.max(1, Math.ceil(err.retryAfterSec)) }
            : {}),
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
    }
    if (err instanceof ZodError) {
      const first = err.issues[0];
      const field = first?.path.join('.') ?? '';
      return reply.status(400).send({
        error: {
          code: 'validation',
          message: first ? `${field ? field + ': ' : ''}${first.message}` : 'Invalid request.',
          details: err.issues.map((i) => ({ path: i.path, message: i.message, code: i.code })),
        },
      });
    }
    const e = err as { statusCode?: number; code?: string };
    if (e.statusCode === 413 || e.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply.status(413).send({
        error: { code: 'payload_too_large', message: 'Request payload exceeds the maximum allowed size.' },
      });
    }
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      const genericMsg =
        e.statusCode === 415
          ? 'Unsupported media type.'
          : e.statusCode === 404
            ? 'Not found.'
            : e.statusCode === 405
              ? 'Method not allowed.'
              : 'Invalid request payload.';
      return reply.status(e.statusCode).send({ error: { code: 'bad_request', message: genericMsg } });
    }
    req.log.error({ err }, 'unhandled error');
    return reply
      .status(500)
      .send({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } });
  });

  app.get('/healthz', async () => ({ ok: true }));

  // Cache gateway health check for 10s so unauthenticated /readyz cannot amplify outbound HTTP calls.
  let cachedGatewayHealth: { ok: boolean; at: number } | null = null;
  app.get('/readyz', async (_req, reply) => {
    const checks = { db: false, redis: false, gateway: false };
    try {
      await ctx.db.query('SELECT 1');
      checks.db = true;
    } catch {
      /* reported below */
    }
    try {
      checks.redis = (await ctx.redis.ping()) === 'PONG';
    } catch {
      /* reported below */
    }
    const nowMs = Date.now();
    if (cachedGatewayHealth && nowMs - cachedGatewayHealth.at < 10_000) {
      checks.gateway = cachedGatewayHealth.ok;
    } else {
      checks.gateway = await ctx.gateway.health();
      cachedGatewayHealth = { ok: checks.gateway, at: nowMs };
    }
    // The gateway is not required for gameplay; report it without failing readiness.
    const ready = checks.db && checks.redis;
    return reply.status(ready ? 200 : 503).send({ ready, checks });
  });

  app.get('/metrics', async (req, reply) => {
    const internalHeader = req.headers['x-internal-secret'];
    const hasValidSecret =
      typeof internalHeader === 'string' &&
      internalHeader.length > 0 &&
      timingSafeStringEqual(internalHeader, ctx.config.INTERNAL_SECRET);
    const hasForwardedHeader = Boolean(
      req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-real-ip'],
    );
    const socketIp = normalizeIp(req.socket?.remoteAddress);
    const allowed = hasValidSecret || (!hasForwardedHeader && isPrivateOrLoopbackIp(socketIp));
    if (!allowed) return reply.status(404).send();
    reply.header('content-type', 'text/plain; version=0.0.4');
    return metrics.render();
  });

  playerRoutes(app, full);
  weatherRoutes(app, full);
  adminRoutes(app, full);
  internalRoutes(app, full);
  farmRoutes(app, full);
  horrorRoutes(app, full);
  dntuHorrorRoutes(app, full);
  residentRoutes(app, full);
  return { app, ctx: full };
}
