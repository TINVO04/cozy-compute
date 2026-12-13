import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { requireAdmin } from '../auth.js';
import { withTx } from '../db.js';
import { audit } from '../services/audit.js';
import { worldWeather, weatherOverrideSchema, worldConceptPatchSchema } from '../services/weather.js';
import { invalidateRawSetting } from '../settings.js';
import { DEFAULT_TOWN_CONCEPT, fishingConditions } from '@cozy/game-data';

export function weatherRoutes(app: FastifyInstance, ctx: AppContext) {
  let cachedWeather: { data: Awaited<ReturnType<typeof worldWeather>>; at: number } | null = null;
  let lastRedisSyncAt = 0;

  const getCachedWeather = async () => {
    const nowMs = Date.now();
    // Bypass short cache in test mode so clock/admin override tests observe immediate changes.
    if (ctx.config.NODE_ENV !== 'test' && cachedWeather && nowMs - cachedWeather.at < 15_000) {
      return cachedWeather.data;
    }
    const weather = await worldWeather(ctx);
    cachedWeather = { data: weather, at: nowMs };
    // Never trigger a Redis PUBLISH storm on every unauthenticated GET; throttle cache refresh to >= 60s.
    if (nowMs - lastRedisSyncAt >= 60_000) {
      lastRedisSyncAt = nowMs;
      void ctx.redis.set('world:weather', JSON.stringify(weather), 'EX', 120).catch(() => undefined);
    }
    return weather;
  };

  const broadcastWeather = async () => {
    invalidateRawSetting('world_weather');
    const weather = await worldWeather(ctx);
    cachedWeather = { data: weather, at: Date.now() };
    lastRedisSyncAt = Date.now();
    try {
      await ctx.redis.set('world:weather', JSON.stringify(weather));
      await ctx.redis.publish('weather:updated', JSON.stringify(weather));
    } catch {
      // Redis optional in isolated environments
    }
    return weather;
  };

  app.get('/world/weather', async () => getCachedWeather());
  app.get('/activities/fishing/conditions', async () => fishingConditions(await getCachedWeather()));
  app.put('/admin/weather', async (req) => {
    const admin = requireAdmin(req);
    const body = weatherOverrideSchema.parse(req.body);
    let finalOverride = body;
    await withTx(ctx.db, async (tx) => {
      const curRes = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'world_weather'`,
      );
      const curParsed = weatherOverrideSchema.safeParse(curRes.rows[0]?.value);
      const cur = curParsed.success ? curParsed.data : undefined;
      if (body.enabled) {
        finalOverride = weatherOverrideSchema.parse({
          ...(cur ?? {}),
          ...body,
          enabled: true,
        });
      } else {
        // Restoring realtime weather preserves the active seasonal town concept & Santa flyby state.
        finalOverride = weatherOverrideSchema.parse({
          enabled: false,
          ...(body.townConcept !== undefined
            ? { townConcept: body.townConcept }
            : cur?.townConcept !== undefined
              ? { townConcept: cur.townConcept }
              : {}),
          ...(body.santaFlybyAt !== undefined
            ? { santaFlybyAt: body.santaFlybyAt }
            : cur?.santaFlybyAt !== undefined
              ? { santaFlybyAt: cur.santaFlybyAt }
              : {}),
        });
      }
      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('world_weather', $1, now())
        ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(finalOverride)],
      );
      await audit(tx, admin.id, 'weather.update', 'settings', 'world_weather', null, finalOverride);
    });
    return broadcastWeather();
  });

  app.put('/admin/world-concept', async (req) => {
    const admin = requireAdmin(req);
    const patch = worldConceptPatchSchema.parse(req.body);
    await withTx(ctx.db, async (tx) => {
      const curRes = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'world_weather'`,
      );
      const curParsed = weatherOverrideSchema.safeParse(curRes.rows[0]?.value);
      const cur = curParsed.success ? curParsed.data : { enabled: false };
      const nextConcept = patch.townConcept ?? cur.townConcept ?? DEFAULT_TOWN_CONCEPT;
      const nextOverride = weatherOverrideSchema.parse({
        ...cur,
        townConcept: nextConcept,
        ...(patch.triggerSanta ? { santaFlybyAt: Date.now() } : {}),
      });
      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('world_weather', $1, now())
        ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(nextOverride)],
      );
      await audit(tx, admin.id, 'world.concept.update', 'settings', 'world_weather', null, {
        townConcept: nextConcept,
        triggerSanta: !!patch.triggerSanta,
      });
    });
    return broadcastWeather();
  });
}
