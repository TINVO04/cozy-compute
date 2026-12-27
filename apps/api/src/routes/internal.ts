import { CAVE_MAX_FLOOR } from '@cozy/game-data';
import { issueTrafficFine } from '../services/traffic.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { resolveSession } from '../auth.js';
import type { AppContext } from '../context.js';
import { forbidden, unauthorized } from '../errors.js';
import { raiseFlag } from '../services/abuse.js';
import { partyState } from '../services/party.js';
import { resolvedAppearance } from '../services/players.js';
import { caveTransaction, TRIP_POTIONS } from '../services/cave.js';
import { abandonHorrorRun, completeHorrorRun, startHorrorRun } from '../services/horror.js';
import { runAutoFarmHelpers } from '../services/farm-helpers.js';
import { enforceRateLimit, recordSecurityEvent, resolveClientIp } from '../services/security.js';
import { timingSafeStringEqual } from '../services/text-sanitize.js';

async function requireInternal(req: FastifyRequest, reply: FastifyReply, ctx: AppContext) {
  const ip = req.clientIp ?? resolveClientIp(req, ctx.config);
  const rawHeader = req.headers['x-internal-secret'];
  const given = typeof rawHeader === 'string' ? rawHeader : '';
  if (!given || !timingSafeStringEqual(given, ctx.config.INTERNAL_SECRET)) {
    // Rate-limit and audit unauthorized attempts against /internal/* so exposed endpoints cannot be brute-forced.
    await enforceRateLimit(ctx, reply, { bucket: 'internal.auth_fail', max: 10, windowMs: 60_000 }, ip, {
      ip,
      route: req.routeOptions.url ?? '/internal/*',
    });
    await recordSecurityEvent(
      ctx,
      {
        source: 'api',
        category: 'internal_auth_fail',
        severity: 'high',
        action: 'forbidden',
        ip,
        routeOrRoom: req.routeOptions.url ?? req.url,
      },
      { persistDb: true },
    );
    throw forbidden();
  }
}

/** Endpoints used only by the realtime server. Protected by a shared secret and never routed publicly. */
export function internalRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post('/internal/security/events', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const body = z
      .object({
        source: z.enum(['realtime', 'api']).default('realtime'),
        category: z.string().trim().min(1).max(60),
        severity: z.enum(['low', 'medium', 'high', 'critical']),
        action: z.string().trim().min(1).max(80),
        ip: z.string().trim().max(64).nullable().optional(),
        userId: z.string().uuid().nullable().optional(),
        room: z.string().trim().max(80).nullable().optional(),
        routeOrRoom: z.string().trim().max(80).nullable().optional(),
        bucket: z.string().trim().max(60).nullable().optional(),
        detail: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(req.body);

    const serializedDetail = JSON.stringify(body.detail ?? {});
    const safeDetail = serializedDetail.length <= 4096 ? (body.detail ?? {}) : { truncated: true };

    const ev = await recordSecurityEvent(ctx, {
      source: body.source,
      category: body.category,
      severity: body.severity,
      action: body.action,
      ip: body.ip ?? null,
      userId: body.userId ?? null,
      routeOrRoom: body.routeOrRoom ?? body.room ?? null,
      bucket: body.bucket ?? null,
      detail: safeDetail,
    });

    if (
      body.userId &&
      ev.category === 'anti_cheat' &&
      (body.severity === 'high' || body.severity === 'critical')
    ) {
      await raiseFlag(
        ctx.db,
        body.userId,
        `rt:${body.action.slice(0, 40)}`,
        body.severity === 'critical' ? 'high' : 'medium',
        body.severity === 'critical' ? 60 : 30,
        { room: body.room ?? body.routeOrRoom, ...safeDetail },
      ).catch(() => undefined);
    }

    return { ok: true, id: ev.id };
  });

  app.post('/internal/horror/start', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const body = z
      .object({
        userId: z.string().uuid(),
        lobbyCode: z.string().max(12).nullable().optional(),
        partySize: z.number().int().min(1).max(4).optional(),
      })
      .parse(req.body);
    return startHorrorRun(ctx, body.userId, {
      lobbyCode: body.lobbyCode ?? null,
      partySize: body.partySize,
    });
  });

  app.post('/internal/horror/complete', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const body = z
      .object({
        runId: z.string().uuid(),
        userId: z.string().uuid(),
        clearMs: z.number().min(0).max(86_400_000),
        caughtCount: z.number().int().min(0).max(1000),
        partySize: z.number().int().min(1).max(4).optional(),
        ending: z.enum(['neighbor_rescue', 'demon_sealed', 'spirit_freed']).optional(),
      })
      .parse(req.body);
    return completeHorrorRun(ctx, body);
  });

  app.post('/internal/horror/abandon', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const body = z
      .object({
        runId: z.string().uuid(),
        userId: z.string().uuid(),
        reason: z.string().max(80).optional(),
      })
      .parse(req.body);
    return abandonHorrorRun(ctx, body);
  });

  app.post('/internal/party', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const { userId } = z.object({ userId: z.string().uuid() }).parse(req.body);
    const { members } = await partyState(ctx, userId);
    return { members: members.map(({ id, name }) => ({ id, name })) };
  });

  app.post('/internal/cave', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const body = z
      .object({
        userId: z.string().uuid(),
        action: z.enum([
          'load',
          'buy',
          'sell',
          'loot',
          'buy_potion',
          'use_potion',
          'progress',
          'bank',
          'temper',
          'cook',
          'eat',
          'lore',
          'weekly',
          'arts',
          'form',
          'study',
          'world',
        ]),
        requestId: z.string().min(1).max(160),
        item: z.string().max(30).optional(),
        quantity: z.number().int().min(1).max(20).optional(),
        floor: z.number().int().min(1).max(CAVE_MAX_FLOOR).optional(),
        bonusPotion: z.boolean().optional(),
        lore: z
          .object({
            gems: z.array(z.string().max(20)).max(40),
            foes: z.array(z.string().max(20)).max(20),
            reactions: z.array(z.string().max(20)).max(12),
            /** The region whose guardian has just fallen. */
            cleared: z.number().int().min(1).max(6).optional(),
            /** How deep in the Abyss that was. */
            depth: z.number().int().min(1).max(5).optional(),
          })
          .optional(),
        arts: z
          .object({
            set: z.array(z.string().max(12)).max(8).optional(),
            duel: z.array(z.string().max(12)).max(8).optional(),
            kinds: z.record(z.string().max(30), z.string().max(10)).optional(),
            form: z.record(z.string().max(12), z.string().max(2)).optional(),
            seals: z.array(z.number().int()).max(6).optional(),
            soul: z.string().max(20).optional(),
          })
          .optional(),
        weekly: z
          .object({
            week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            ms: z.number().int().min(1).max(86_400_000),
            weapon: z.string().max(30),
          })
          .optional(),
        bank: z
          .object({
            resources: z.object({
              stone: z.number().int().min(0),
              iron: z.number().int().min(0),
              crystal: z.number().int().min(0),
              obsidian: z.number().int().min(0),
              void_shard: z.number().int().min(0),
            }),
            essence: z.number().int().min(0),
            potions: z.number().int().min(0).max(TRIP_POTIONS),
          })
          .optional(),
      })
      .parse(req.body);
    return caveTransaction(ctx, body);
  });
  app.post('/internal/traffic-fine', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const b = z
      .object({
        userId: z.string().uuid(),
        ticketId: z.string().uuid(),
        violation: z.enum(['red_light', 'off_road']),
      })
      .parse(req.body);
    return issueTrafficFine(ctx, b.userId, b.ticketId, b.violation);
  });
  app.post('/internal/bida/result', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const b = z
      .object({
        id: z.string().uuid(),
        hostId: z.string().uuid(),
        guestId: z.string().uuid(),
        winnerId: z.string().uuid(),
        mode: z.enum(['8ball', 'carom']),
      })
      .parse(req.body);
    if (b.hostId === b.guestId || ![b.hostId, b.guestId].includes(b.winnerId)) throw forbidden();
    await ctx.db.query(
      'INSERT INTO bida_matches(id,host_id,guest_id,winner_id,mode) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
      [b.id, b.hostId, b.guestId, b.winnerId, b.mode],
    );
    return { ok: true };
  });
  app.post('/internal/session', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const { token } = z.object({ token: z.string().max(200) }).parse(req.body);
    const user = await resolveSession(ctx.db, token, ctx.redis);
    if (!user || user.status !== 'active') throw unauthorized('Session expired. Please sign in again.');
    const [p, muted, appearance] = await Promise.all([
      ctx.db.query<{ display_name: string; status_text: string; fame: number }>(
        'SELECT display_name, status_text, fame FROM profiles WHERE user_id = $1',
        [user.id],
      ),
      ctx.db.query<{ muted_id: string }>('SELECT muted_id FROM mutes WHERE user_id = $1', [user.id]),
      resolvedAppearance(ctx.db, user.id),
    ]);
    return {
      userId: user.id,
      role: user.role,
      displayName: p.rows[0]!.display_name,
      statusText: p.rows[0]!.status_text,
      fame: p.rows[0]!.fame,
      appearance,
      muted: muted.rows.map((m) => m.muted_id),
    };
  });

  app.post('/internal/apartment', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const b = z
      .object({ ownerId: z.string().uuid(), viewerId: z.string().uuid().nullable() })
      .parse(req.body);
    const r = await ctx.db.query<{ id: string; published: boolean; display_name: string }>(
      'SELECT a.id, a.published, p.display_name FROM apartments a JOIN profiles p ON p.user_id = a.user_id WHERE a.user_id = $1',
      [b.ownerId],
    );
    const apt = r.rows[0];
    if (!apt) return { allowed: false, ownerName: '', objects: [] };
    const objects = await ctx.db.query<{
      item_id: string;
      x: number;
      y: number;
      rotation: number;
      size_w: number;
      size_h: number;
    }>(
      'SELECT o.item_id, o.x, o.y, o.rotation, d.size_w, d.size_h FROM apartment_objects o JOIN item_definitions d ON d.id = o.item_id WHERE o.apartment_id = $1',
      [apt.id],
    );
    return {
      allowed: b.viewerId === null || apt.published || b.ownerId === b.viewerId,
      ownerName: apt.display_name,
      objects: objects.rows.map((o) => ({
        itemId: o.item_id,
        x: o.x,
        y: o.y,
        rotation: o.rotation,
        size: { w: o.size_w, h: o.size_h },
      })),
    };
  });

  app.post('/internal/farm-access', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const b = z
      .object({
        ownerId: z.string().uuid(),
        visitorId: z.string().uuid(),
        farmToken: z.string().max(128).optional(),
      })
      .parse(req.body);

    const accessRes = await ctx.db.query<{
      display_name: string | null;
      farm_id: string | null;
      farm_level: number | null;
      is_public: boolean | null;
      access_version: string | null;
      tractor_tier: number | null;
      tractor_fuel: number | null;
    }>(
      `SELECT p.display_name,
              f.id AS farm_id,
              f.farm_level,
              f.is_public,
              f.access_version,
              t.tier AS tractor_tier,
              t.fuel AS tractor_fuel
         FROM (SELECT $1::uuid AS user_id) u
         LEFT JOIN profiles p ON p.user_id = u.user_id
         LEFT JOIN farms f ON f.user_id = u.user_id
         LEFT JOIN farm_tractor t ON t.farm_id = f.id`,
      [b.ownerId],
    );
    const row = accessRes.rows[0];
    const ownerName = row?.display_name ?? undefined;
    const hasFarm = Boolean(row?.farm_id);
    const farmLevel = Math.max(1, Number(row?.farm_level ?? 1));
    const tractorTier = Number(row?.tractor_tier ?? 0);
    const tractorFuel = Number(row?.tractor_fuel ?? 0);

    if (b.ownerId === b.visitorId) {
      return { allowed: true, isOwner: true, ownerName, farmLevel, tractorTier, tractorFuel };
    }

    if (!hasFarm) return { allowed: false, isOwner: false };

    if (row?.is_public) {
      return { allowed: true, isOwner: false, ownerName, farmLevel, tractorTier };
    }

    // Check persistent Redis visitor PIN grant (survives browser reloads & valley travel!)
    if (row?.access_version) {
      const grantedVersion = await ctx.redis.get(`farm:grant:${b.ownerId}:${b.visitorId}`);
      if (grantedVersion && grantedVersion === row.access_version) {
        return { allowed: true, isOwner: false, ownerName, farmLevel, tractorTier };
      }
    }

    if (b.farmToken) {
      const stored = await ctx.redis.get(`fauth:${b.farmToken}`);
      if (stored) {
        try {
          const parsed = JSON.parse(stored) as { ownerId: string; visitorId: string; farmVersion?: string };
          if (
            parsed.ownerId === b.ownerId &&
            parsed.visitorId === b.visitorId &&
            row?.access_version !== null &&
            parsed.farmVersion === row?.access_version
          ) {
            return { allowed: true, isOwner: false, ownerName, farmLevel, tractorTier };
          }
        } catch {
          // ignore
        }
      }
    }

    return { allowed: false, isOwner: false };
  });

  app.post('/internal/farm-helpers-tick', async (req, reply) => {
    await requireInternal(req, reply, ctx);
    const b = z.object({ ownerId: z.string().uuid() }).parse(req.body);
    return runAutoFarmHelpers(ctx, b.ownerId, { source: 'online_tick' });
  });
}
