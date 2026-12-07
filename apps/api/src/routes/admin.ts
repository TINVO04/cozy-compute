import net from 'node:net';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { invalidateUserSessionCache, requireAdmin } from '../auth.js';
import type { AppContext } from '../context.js';
import { withTx } from '../db.js';
import { postLedger } from '../ledger.js';
import { AppError, badRequest, forbidden, notFound } from '../errors.js';
import * as ai from '../services/ai.js';
import { audit } from '../services/audit.js';
import { scheduleNext, finishEvent } from '../services/events.js';
import { getSetting, invalidateRawSetting, settingSchema, type SettingKey } from '../settings.js';
import { getPresence } from '../redis.js';
import * as mythicFish from '../services/mythic-fish.js';
import {
  createSecurityBlock,
  generateSecureOtp,
  getSecurityOverview,
  listActiveBlocks,
  listSecurityEvents,
  removeSecurityBlock,
  resolveClientIp,
  storeOtpCode,
} from '../services/security.js';
import { escapeLikePattern, normalizeIp, validateUpstreamBaseUrl } from '../services/text-sanitize.js';
import {
  FISH,
  SHADOW_TIER_CONFIG,
  SHADOW_TIER_IDS,
  getFishArchetype,
  getFishShadowTier,
  DEFAULT_FISHING_BEHAVIOR_CONFIG,
  type FishingBehaviorConfig,
  type FishShadowTier,
  type ShadowTierOverride,
} from '@cozy/game-data';

const SECRET_REF = /^UPSTREAM_KEY_[A-Z0-9_]{1,40}$/;

const modelInput = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{2,40}$/, 'Lowercase letters, numbers and dashes.'),
  displayName: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).default(''),
  publicModelName: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9._-]{1,60}$/, 'Lowercase model alias, e.g. creator-pro.'),
  upstreamProvider: z
    .enum(['openai', 'hosted_vllm', 'azure', 'anthropic', 'gemini', 'ollama'])
    .default('openai'),
  upstreamModelName: z.string().trim().min(1).max(200),
  upstreamBaseUrl: z.string().trim().url().max(300),
  secretRef: z
    .string()
    .trim()
    .regex(SECRET_REF, 'Must be the name of an UPSTREAM_KEY_* variable configured on the gateway.'),
  enabled: z.boolean(),
  allowExternalUse: z.boolean().default(true),
  creditMultiplier: z.number().positive().max(1000),
  inputCostPerMtok: z.number().min(0).max(100000),
  outputCostPerMtok: z.number().min(0).max(100000),
  rpm: z.number().int().positive().max(100000),
  tpm: z.number().int().positive().max(100_000_000),
  contextLimit: z.number().int().positive().nullable().default(null),
  userMonthlyBudgetCents: z.number().int().nonnegative().nullable().default(null),
});

function adminModel(m: ai.ModelRow) {
  return {
    id: m.id,
    slug: m.slug,
    displayName: m.display_name,
    description: m.description,
    publicModelName: m.public_model_name,
    upstreamProvider: m.upstream_provider,
    upstreamModelName: m.upstream_model_name,
    upstreamBaseUrl: m.upstream_base_url,
    secretRef: m.secret_ref,
    enabled: m.enabled,
    allowExternalUse: m.allow_external_use,
    creditMultiplier: m.credit_multiplier,
    inputCostPerMtok: m.input_cost_per_mtok,
    outputCostPerMtok: m.output_cost_per_mtok,
    rpm: m.rpm,
    tpm: m.tpm,
    contextLimit: m.context_limit,
    userMonthlyBudgetCents: m.user_monthly_budget_cents,
    gatewaySyncedAt: m.gateway_synced_at?.toISOString() ?? null,
    updatedAt: m.updated_at.toISOString(),
  };
}

async function syncModelToGateway(ctx: AppContext, m: ai.ModelRow) {
  try {
    if (m.enabled) {
      await ctx.gateway.upsertModel({
        id: m.id,
        publicName: m.public_model_name,
        provider: m.upstream_provider,
        upstreamModel: m.upstream_model_name,
        upstreamBaseUrl: m.upstream_base_url,
        secretRef: m.secret_ref,
        rpm: m.rpm,
        tpm: m.tpm,
        inputCostPerMtok: m.input_cost_per_mtok,
        outputCostPerMtok: m.output_cost_per_mtok,
        contextLimit: m.context_limit,
      });
    } else {
      // Disabled models are removed from the gateway so no key can reach them.
      await ctx.gateway.deleteModel(m.id);
    }
    await ctx.db.query('UPDATE model_deployments SET gateway_synced_at = now() WHERE id = $1', [m.id]);
  } catch (err) {
    ctx.log.error({ err, modelId: m.id }, 'model gateway sync failed');
    await ctx.db.query('UPDATE model_deployments SET gateway_synced_at = NULL WHERE id = $1', [m.id]);
    throw new AppError(
      502,
      'gateway_sync_failed',
      'Saved, but the AI gateway could not be updated. Use "Retry sync" once the gateway is reachable.',
    );
  }
}

export function adminRoutes(app: FastifyInstance, ctx: AppContext) {
  app.addHook('onSend', async (req, reply, payload) => {
    if (
      (req.method === 'PUT' || req.method === 'DELETE') &&
      reply.statusCode < 400 &&
      (req.url.startsWith('/admin/fish') || req.url.startsWith('/admin/fishing/behavior'))
    ) {
      invalidateRawSetting('fish_sizes');
      invalidateRawSetting('fish_shadow_tiers');
      invalidateRawSetting('fish_species_shadows');
      invalidateRawSetting('fishing_behavior_config');
    }
    return payload;
  });

  app.get('/admin/server', async (req) => {
    requireAdmin(req);
    const checks = await Promise.allSettled([
      ctx.db.query('SELECT 1'),
      ctx.redis.ping(),
      ctx.gateway.health(),
    ]);
    const database = checks[0].status === 'fulfilled';
    const redis = checks[1].status === 'fulfilled';
    const gateway = checks[2].status === 'fulfilled' && checks[2].value === true;
    return {
      status: database && redis && gateway ? 'healthy' : 'degraded',
      checkedAt: ctx.now().toISOString(),
      process: {
        pid: process.pid,
        node: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        environment: ctx.config.NODE_ENV,
      },
      services: { database, redis, gateway },
      runtime: {
        apiPort: ctx.config.API_PORT,
        jobsEnabled: ctx.config.JOBS_ENABLED,
        publicGatewayUrl: ctx.config.PUBLIC_GATEWAY_URL,
        corsOrigins: ctx.config.corsOrigins,
      },
    };
  });

  app.get('/admin/overview', async (req) => {
    requireAdmin(req);
    const policy = await getSetting(ctx.db, 'ai_policy');
    const pool = await ai.poolStatus(ctx.db, policy, ctx.now());
    const stats = await ctx.db.query<{
      players: number;
      new_today: number;
      active_keys: number;
      open_flags: number;
      open_reports: number;
      coin_issued_today: number;
      coin_burned_today: number;
      spend_cents: number;
    }>(
      `SELECT (SELECT count(*)::int FROM users) AS players,
              (SELECT count(*)::int FROM users WHERE created_at > now() - interval '1 day') AS new_today,
              (SELECT count(*)::int FROM player_ai_keys WHERE status = 'active') AS active_keys,
              (SELECT count(*)::int FROM abuse_flags WHERE status = 'open') AS open_flags,
              (SELECT count(*)::int FROM reports WHERE status = 'open') AS open_reports,
              (SELECT coalesce(sum(amount), 0)::bigint FROM ledger_entries WHERE currency = 'coin' AND amount > 0 AND created_at > now() - interval '1 day') AS coin_issued_today,
              (SELECT coalesce(-sum(amount), 0)::bigint FROM ledger_entries WHERE currency = 'coin' AND amount < 0 AND created_at > now() - interval '1 day') AS coin_burned_today,
              (SELECT coalesce(sum(spend_cents), 0)::float FROM player_ai_keys) AS spend_cents`,
    );
    const redemptions = await ctx.db.query<{ kind: string; status: string; n: number }>(
      `SELECT kind, status, count(*)::int AS n FROM ai_redemptions WHERE created_at > now() - interval '7 days' GROUP BY kind, status`,
    );
    const online = await ctx.redis.hlen('presence:online');
    return {
      policy,
      pool,
      stats: stats.rows[0],
      redemptions: redemptions.rows,
      online,
      gatewayHealthy: await ctx.gateway.health(),
    };
  });

  // ---------------------------------------------------------------- models
  app.get('/admin/models', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<ai.ModelRow>('SELECT * FROM model_deployments ORDER BY created_at');
    return r.rows.map(adminModel);
  });

  app.post('/admin/models', async (req) => {
    const admin = requireAdmin(req);
    const b = modelInput.parse(req.body);
    const urlCheck = validateUpstreamBaseUrl(b.upstreamBaseUrl, ctx.config.allowPrivateUpstreamUrls);
    if (!urlCheck.ok) {
      throw badRequest('invalid_upstream_url', urlCheck.reason);
    }
    const created = await withTx(ctx.db, async (tx) => {
      const r = await tx
        .query<ai.ModelRow>(
          `INSERT INTO model_deployments (slug, display_name, description, public_model_name, upstream_provider, upstream_model_name,
           upstream_base_url, secret_ref, enabled, allow_external_use, credit_multiplier, input_cost_per_mtok, output_cost_per_mtok,
           rpm, tpm, context_limit, user_monthly_budget_cents)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
          [
            b.slug,
            b.displayName,
            b.description,
            b.publicModelName,
            b.upstreamProvider,
            b.upstreamModelName,
            b.upstreamBaseUrl,
            b.secretRef,
            b.enabled,
            b.allowExternalUse,
            b.creditMultiplier,
            b.inputCostPerMtok,
            b.outputCostPerMtok,
            b.rpm,
            b.tpm,
            b.contextLimit,
            b.userMonthlyBudgetCents,
          ],
        )
        .catch((err: { code?: string }) => {
          if (err.code === '23505')
            throw badRequest('duplicate', 'A model with that slug or public name already exists.');
          throw err;
        });
      await audit(
        tx,
        admin.id,
        'model.create',
        'model_deployment',
        r.rows[0]!.id,
        null,
        adminModel(r.rows[0]!),
      );
      return r.rows[0]!;
    });
    await syncModelToGateway(ctx, created);
    return adminModel(created);
  });

  app.put('/admin/models/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = modelInput.parse(req.body);
    const urlCheck = validateUpstreamBaseUrl(b.upstreamBaseUrl, ctx.config.allowPrivateUpstreamUrls);
    if (!urlCheck.ok) {
      throw badRequest('invalid_upstream_url', urlCheck.reason);
    }
    const after = await withTx(ctx.db, async (tx) => {
      const prev = await tx.query<ai.ModelRow>('SELECT * FROM model_deployments WHERE id = $1 FOR UPDATE', [
        id,
      ]);
      if (!prev.rows[0]) throw notFound('Model not found.');
      const r = await tx.query<ai.ModelRow>(
        `UPDATE model_deployments SET slug=$2, display_name=$3, description=$4, public_model_name=$5, upstream_provider=$6,
           upstream_model_name=$7, upstream_base_url=$8, secret_ref=$9, enabled=$10, allow_external_use=$11, credit_multiplier=$12,
           input_cost_per_mtok=$13, output_cost_per_mtok=$14, rpm=$15, tpm=$16, context_limit=$17, user_monthly_budget_cents=$18,
           updated_at = now()
         WHERE id = $1 RETURNING *`,
        [
          id,
          b.slug,
          b.displayName,
          b.description,
          b.publicModelName,
          b.upstreamProvider,
          b.upstreamModelName,
          b.upstreamBaseUrl,
          b.secretRef,
          b.enabled,
          b.allowExternalUse,
          b.creditMultiplier,
          b.inputCostPerMtok,
          b.outputCostPerMtok,
          b.rpm,
          b.tpm,
          b.contextLimit,
          b.userMonthlyBudgetCents,
        ],
      );
      if (prev.rows[0].public_model_name !== b.publicModelName) {
        const keys = await tx.query(
          "SELECT 1 FROM player_ai_keys WHERE allowed_models ? $1 AND status IN ('active', 'suspended') LIMIT 1",
          [id],
        );
        if (keys.rowCount)
          throw badRequest(
            'alias_in_use',
            'Players hold active keys for this alias. Create a new model instead of renaming.',
          );
      }
      await audit(
        tx,
        admin.id,
        'model.update',
        'model_deployment',
        id,
        adminModel(prev.rows[0]),
        adminModel(r.rows[0]!),
      );
      return r.rows[0]!;
    });
    await syncModelToGateway(ctx, after);
    return adminModel(after);
  });

  app.post('/admin/models/:id/sync', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const r = await ctx.db.query<ai.ModelRow>('SELECT * FROM model_deployments WHERE id = $1', [id]);
    if (!r.rows[0]) throw notFound('Model not found.');
    await syncModelToGateway(ctx, r.rows[0]);
    await audit(ctx.db, admin.id, 'model.sync', 'model_deployment', id, null, null);
    return { ok: true };
  });

  app.post('/admin/models/:id/test', async (req) => {
    requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const r = await ctx.db.query<ai.ModelRow>('SELECT * FROM model_deployments WHERE id = $1', [id]);
    const m = r.rows[0];
    if (!m) throw notFound('Model not found.');
    if (!m.enabled)
      return { ok: false, latencyMs: 0, message: 'Enable the model to test it through the gateway.' };
    return ctx.gateway.testModel(m.public_model_name);
  });

  // ---------------------------------------------------------------- settings
  app.get('/admin/settings', async (req) => {
    requireAdmin(req);
    return {
      ai_policy: await getSetting(ctx.db, 'ai_policy'),
      event_schedule: await getSetting(ctx.db, 'event_schedule'),
    };
  });

  app.put('/admin/settings/:key', async (req) => {
    const admin = requireAdmin(req);
    const { key } = z.object({ key: z.enum(['ai_policy', 'event_schedule']) }).parse(req.params);
    const value = settingSchema(key as SettingKey).parse(req.body);
    await withTx(ctx.db, async (tx) => {
      const before = await getSetting(tx, key);
      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
        [key, JSON.stringify(value)],
      );
      const b = before as Record<string, unknown>;
      const a = value as Record<string, unknown>;
      const action =
        key === 'ai_policy' && b.redemptionsPaused !== a.redemptionsPaused
          ? a.redemptionsPaused
            ? 'redemptions.pause'
            : 'redemptions.resume'
          : `settings.${key}.update`;
      await audit(tx, admin.id, action, 'settings', key, before, value);
    });
    return value;
  });

  app.get('/admin/activities', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{ slug: string; type: string; config: unknown; enabled: boolean }>(
      'SELECT slug, type, config, enabled FROM activities ORDER BY slug',
    );
    return r.rows;
  });

  app.put('/admin/activities/:slug', async (req) => {
    const admin = requireAdmin(req);
    const { slug } = z.object({ slug: z.string().max(40) }).parse(req.params);
    const b = z
      .object({
        enabled: z.boolean(),
        config: z.record(z.string(), z.union([z.number().min(0), z.array(z.number().min(0))])),
      })
      .parse(req.body);
    await withTx(ctx.db, async (tx) => {
      const prev = await tx.query<{ config: Record<string, unknown>; enabled: boolean }>(
        'SELECT config, enabled FROM activities WHERE slug = $1 FOR UPDATE',
        [slug],
      );
      const p = prev.rows[0];
      if (!p) throw notFound('Activity not found.');
      const unknownKeys = Object.keys(b.config).filter((k) => !Object.hasOwn(p.config, k));
      if (unknownKeys.length)
        throw badRequest('unknown_keys', `Unknown config keys: ${unknownKeys.join(', ')}`);
      const config = { ...p.config, ...b.config };
      await tx.query('UPDATE activities SET config = $2, enabled = $3 WHERE slug = $1', [
        slug,
        JSON.stringify(config),
        b.enabled,
      ]);
      await audit(tx, admin.id, 'activity.update', 'activity', slug, p, { config, enabled: b.enabled });
    });
    return { ok: true };
  });

  function parseFishOverrides(raw: unknown): Record<string, { minSizeCm: number; maxSizeCm: number }> {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' && raw !== null
      ? (raw as Record<string, { minSizeCm: number; maxSizeCm: number }>)
      : {};
  }

  function parseFishShadowOverrides(raw: unknown): Record<string, ShadowTierOverride> {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, ShadowTierOverride>) : {};
  }

  app.get('/admin/fish', async (req) => {
    requireAdmin(req);
    const [sizeRes, shadowTiersRes, speciesShadowsRes] = await Promise.all([
      ctx.db.query<{ value: unknown }>(`SELECT value FROM settings WHERE key = 'fish_sizes'`),
      ctx.db.query<{ value: unknown }>(`SELECT value FROM settings WHERE key = 'fish_shadow_tiers'`),
      ctx.db.query<{ value: unknown }>(`SELECT value FROM settings WHERE key = 'fish_species_shadows'`),
    ]);
    const overrides = parseFishOverrides(sizeRes.rows[0]?.value);
    const tierOverrides = parseFishShadowOverrides(shadowTiersRes.rows[0]?.value);
    const speciesShadowOverrides = parseFishShadowOverrides(speciesShadowsRes.rows[0]?.value);

    return FISH.map((f) => {
      const o = overrides[f.id];
      const minSizeCm = o?.minSizeCm ?? f.minSizeCm;
      const maxSizeCm = o?.maxSizeCm ?? f.maxSizeCm;
      const avgSize = (minSizeCm + maxSizeCm) / 2;
      const defaultShadowTier = getFishShadowTier(avgSize, f.rarity, f.habitat);
      const baseTierCfg = tierOverrides[String(defaultShadowTier)] ?? SHADOW_TIER_CONFIG[defaultShadowTier];
      const customShadow = speciesShadowOverrides[f.id] ?? null;

      return {
        ...f,
        archetype: getFishArchetype(f),
        minSizeCm,
        maxSizeCm,
        defaultMinSizeCm: f.minSizeCm,
        defaultMaxSizeCm: f.maxSizeCm,
        isOverridden: Boolean(o),
        defaultShadowTier,
        customShadow,
        isShadowOverridden: Boolean(customShadow),
        shadowLengthPx: customShadow?.lengthPx ?? baseTierCfg.lengthPx,
        shadowWidthPx: customShadow?.widthPx ?? baseTierCfg.widthPx,
        shadowSwimSpeed: customShadow?.swimSpeed ?? baseTierCfg.swimSpeed,
        shadowWiggleSpeed: customShadow?.wiggleSpeed ?? baseTierCfg.wiggleSpeed,
        shadowHasCrown: customShadow?.hasCrown ?? baseTierCfg.hasCrown ?? false,
        shadowHasGlow: customShadow?.hasGlow ?? baseTierCfg.hasGlow ?? false,
        shadowHasDivineHalo: customShadow?.hasDivineHalo ?? baseTierCfg.hasDivineHalo ?? false,
        shadowHasEternalRings: customShadow?.hasEternalRings ?? baseTierCfg.hasEternalRings ?? false,
      };
    });
  });

  app.put('/admin/fish/:id/size', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().max(60) }).parse(req.params);
    const b = z
      .object({
        minSizeCm: z.number().positive().max(10000),
        maxSizeCm: z.number().positive().max(10000),
      })
      .refine((data) => data.maxSizeCm >= data.minSizeCm, {
        message: 'maxSizeCm must be greater than or equal to minSizeCm',
      })
      .parse(req.body);

    const baseFish = FISH.find((f) => f.id === id);
    if (!baseFish) throw notFound('Fish species not found.');

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_sizes' FOR UPDATE`,
      );
      const current = parseFishOverrides(r.rows[0]?.value);
      const updated = {
        ...current,
        [id]: { minSizeCm: b.minSizeCm, maxSizeCm: b.maxSizeCm },
      };

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_sizes', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(tx, admin.id, 'fish_size.update', 'fish_species', id, current[id] ?? null, b);

      return {
        ...baseFish,
        minSizeCm: b.minSizeCm,
        maxSizeCm: b.maxSizeCm,
        defaultMinSizeCm: baseFish.minSizeCm,
        defaultMaxSizeCm: baseFish.maxSizeCm,
        isOverridden: true,
      };
    });
  });

  app.delete('/admin/fish/:id/size', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().max(60) }).parse(req.params);
    const baseFish = FISH.find((f) => f.id === id);
    if (!baseFish) throw notFound('Fish species not found.');

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_sizes' FOR UPDATE`,
      );
      const current = parseFishOverrides(r.rows[0]?.value);
      const prev = current[id];
      const updated = { ...current };
      delete updated[id];

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_sizes', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(tx, admin.id, 'fish_size.reset', 'fish_species', id, prev ?? null, null);

      return {
        ...baseFish,
        minSizeCm: baseFish.minSizeCm,
        maxSizeCm: baseFish.maxSizeCm,
        defaultMinSizeCm: baseFish.minSizeCm,
        defaultMaxSizeCm: baseFish.maxSizeCm,
        isOverridden: false,
      };
    });
  });

  app.put('/admin/fish/batch-size', async (req) => {
    const admin = requireAdmin(req);
    const b = z
      .object({
        updates: z
          .array(
            z
              .object({
                id: z.string().max(60),
                minSizeCm: z.number().positive().max(10000),
                maxSizeCm: z.number().positive().max(10000),
              })
              .refine((data) => data.maxSizeCm >= data.minSizeCm, {
                message: 'maxSizeCm must be greater than or equal to minSizeCm',
              }),
          )
          .min(1)
          .max(200),
      })
      .parse(req.body);

    for (const u of b.updates) {
      if (!FISH.some((f) => f.id === u.id)) {
        throw badRequest('invalid_species', `Unknown fish species ID: ${u.id}`);
      }
    }

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_sizes' FOR UPDATE`,
      );
      const current = parseFishOverrides(r.rows[0]?.value);
      const updated = { ...current };
      for (const u of b.updates) {
        updated[u.id] = { minSizeCm: u.minSizeCm, maxSizeCm: u.maxSizeCm };
      }

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_sizes', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(tx, admin.id, 'fish_size.batch_update', 'fish_species', 'batch', null, {
        count: b.updates.length,
        speciesIds: b.updates.map((u) => u.id),
      });

      return FISH.map((f) => {
        const o = updated[f.id];
        return {
          ...f,
          minSizeCm: o?.minSizeCm ?? f.minSizeCm,
          maxSizeCm: o?.maxSizeCm ?? f.maxSizeCm,
          defaultMinSizeCm: f.minSizeCm,
          defaultMaxSizeCm: f.maxSizeCm,
          isOverridden: Boolean(o),
        };
      });
    });
  });

  app.post('/admin/fish/batch-reset', async (req) => {
    const admin = requireAdmin(req);
    const b = z
      .object({
        ids: z.array(z.string().max(60)).min(1).max(200),
      })
      .parse(req.body);

    const validSpecies = new Set(FISH.map((f) => f.id));
    for (const id of b.ids) {
      if (!validSpecies.has(id)) {
        throw badRequest('invalid_species', `Unknown fish species ID: ${id}`);
      }
    }

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_sizes' FOR UPDATE`,
      );
      const current = parseFishOverrides(r.rows[0]?.value);
      const updated = { ...current };
      for (const id of b.ids) {
        delete updated[id];
      }

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_sizes', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(tx, admin.id, 'fish_size.batch_reset', 'fish_species', 'batch', null, {
        count: b.ids.length,
        speciesIds: b.ids,
      });

      return FISH.map((f) => {
        const o = updated[f.id];
        return {
          ...f,
          minSizeCm: o?.minSizeCm ?? f.minSizeCm,
          maxSizeCm: o?.maxSizeCm ?? f.maxSizeCm,
          defaultMinSizeCm: f.minSizeCm,
          defaultMaxSizeCm: f.maxSizeCm,
          isOverridden: Boolean(o),
        };
      });
    });
  });

  const shadowTierInput = z.object({
    lengthPx: z.number().positive().max(50000),
    widthPx: z.number().positive().max(25000),
    swimSpeed: z.number().positive().max(50).optional(),
    wiggleSpeed: z.number().positive().max(50).optional(),
    hasCrown: z.boolean().optional(),
    hasGlow: z.boolean().optional(),
    hasDivineHalo: z.boolean().optional(),
    hasEternalRings: z.boolean().optional(),
  });

  const formatAdminShadowTier = (tier: FishShadowTier, o?: ShadowTierOverride) => {
    const base = SHADOW_TIER_CONFIG[tier];
    return {
      tier,
      name: base.name,
      label: base.label,
      color: base.color,
      lengthPx: o?.lengthPx ?? base.lengthPx,
      widthPx: o?.widthPx ?? base.widthPx,
      swimSpeed: o?.swimSpeed ?? base.swimSpeed,
      wiggleSpeed: o?.wiggleSpeed ?? base.wiggleSpeed,
      hasCrown: o?.hasCrown ?? base.hasCrown ?? false,
      hasGlow: o?.hasGlow ?? base.hasGlow ?? false,
      hasDivineHalo: o?.hasDivineHalo ?? base.hasDivineHalo ?? false,
      hasEternalRings: o?.hasEternalRings ?? base.hasEternalRings ?? false,
      defaultLengthPx: base.lengthPx,
      defaultWidthPx: base.widthPx,
      defaultSwimSpeed: base.swimSpeed,
      defaultWiggleSpeed: base.wiggleSpeed,
      isOverridden: Boolean(o),
    };
  };

  app.get('/admin/fish/shadow-tiers', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{ value: unknown }>(
      `SELECT value FROM settings WHERE key = 'fish_shadow_tiers'`,
    );
    const overrides = parseFishShadowOverrides(r.rows[0]?.value);
    return SHADOW_TIER_IDS.map((tier) =>
      formatAdminShadowTier(tier, overrides[String(tier)] ?? overrides[tier]),
    );
  });

  app.put('/admin/fish/shadow-tiers/:tier', async (req) => {
    const admin = requireAdmin(req);
    const { tier } = z.object({ tier: z.coerce.number().int().min(1).max(8) }).parse(req.params) as {
      tier: FishShadowTier;
    };
    const b = shadowTierInput.parse(req.body);
    const baseTier = SHADOW_TIER_CONFIG[tier];
    if (!baseTier) throw notFound('Shadow tier not found.');

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_shadow_tiers' FOR UPDATE`,
      );
      const current = parseFishShadowOverrides(r.rows[0]?.value);
      const updated = {
        ...current,
        [String(tier)]: {
          lengthPx: b.lengthPx,
          widthPx: b.widthPx,
          ...(b.swimSpeed !== undefined ? { swimSpeed: b.swimSpeed } : {}),
          ...(b.wiggleSpeed !== undefined ? { wiggleSpeed: b.wiggleSpeed } : {}),
          ...(b.hasCrown !== undefined ? { hasCrown: b.hasCrown } : {}),
          ...(b.hasGlow !== undefined ? { hasGlow: b.hasGlow } : {}),
          ...(b.hasDivineHalo !== undefined ? { hasDivineHalo: b.hasDivineHalo } : {}),
          ...(b.hasEternalRings !== undefined ? { hasEternalRings: b.hasEternalRings } : {}),
        },
      };

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_shadow_tiers', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(
        tx,
        admin.id,
        'fish_shadow_tier.update',
        'fish_shadow_tier',
        String(tier),
        current[String(tier)] ?? null,
        b,
      );

      return formatAdminShadowTier(tier, updated[String(tier)]);
    });
  });

  app.put('/admin/fish/shadow-tiers', async (req) => {
    const admin = requireAdmin(req);
    const b = z
      .object({
        tiers: z.record(z.coerce.number().int().min(1).max(8), shadowTierInput),
      })
      .parse(req.body);

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_shadow_tiers' FOR UPDATE`,
      );
      const current = parseFishShadowOverrides(r.rows[0]?.value);
      const updated = { ...current };
      for (const [t, patch] of Object.entries(b.tiers)) {
        if (!patch) continue;
        updated[t] = {
          lengthPx: patch.lengthPx,
          widthPx: patch.widthPx,
          ...(patch.swimSpeed !== undefined ? { swimSpeed: patch.swimSpeed } : {}),
          ...(patch.wiggleSpeed !== undefined ? { wiggleSpeed: patch.wiggleSpeed } : {}),
          ...(patch.hasCrown !== undefined ? { hasCrown: patch.hasCrown } : {}),
          ...(patch.hasGlow !== undefined ? { hasGlow: patch.hasGlow } : {}),
          ...(patch.hasDivineHalo !== undefined ? { hasDivineHalo: patch.hasDivineHalo } : {}),
          ...(patch.hasEternalRings !== undefined ? { hasEternalRings: patch.hasEternalRings } : {}),
        };
      }

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_shadow_tiers', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(tx, admin.id, 'fish_shadow_tier.batch_update', 'fish_shadow_tier', 'batch', null, b);

      return SHADOW_TIER_IDS.map((tier) =>
        formatAdminShadowTier(tier, updated[String(tier)] ?? updated[tier]),
      );
    });
  });

  app.delete('/admin/fish/shadow-tiers/:tier', async (req) => {
    const admin = requireAdmin(req);
    const { tier } = z.object({ tier: z.coerce.number().int().min(1).max(8) }).parse(req.params) as {
      tier: FishShadowTier;
    };
    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_shadow_tiers' FOR UPDATE`,
      );
      const current = parseFishShadowOverrides(r.rows[0]?.value);
      const prev = current[String(tier)];
      const updated = { ...current };
      delete updated[String(tier)];

      await tx.query(
        `INSERT INTO settings (key, value, updated_at) VALUES ('fish_shadow_tiers', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(updated)],
      );

      await audit(
        tx,
        admin.id,
        'fish_shadow_tier.reset',
        'fish_shadow_tier',
        String(tier),
        prev ?? null,
        null,
      );

      return formatAdminShadowTier(tier);
    });
  });

  app.delete('/admin/fish/shadow-tiers', async (req) => {
    const admin = requireAdmin(req);
    return withTx(ctx.db, async (tx) => {
      await tx.query(`DELETE FROM settings WHERE key = 'fish_shadow_tiers'`);
      await audit(tx, admin.id, 'fish_shadow_tier.reset_all', 'fish_shadow_tier', 'all', null, null);
      return SHADOW_TIER_IDS.map((tier) => formatAdminShadowTier(tier));
    });
  });

  app.put('/admin/fish/:id/shadow', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().max(60) }).parse(req.params);
    const baseFish = FISH.find((f) => f.id === id);
    if (!baseFish) throw notFound('Fish species not found.');

    const b = shadowTierInput.parse(req.body);

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_species_shadows' FOR UPDATE`,
      );
      const current = parseFishShadowOverrides(r.rows[0]?.value);
      const prev = current[id] ?? null;
      current[id] = {
        lengthPx: b.lengthPx,
        widthPx: b.widthPx,
        swimSpeed: b.swimSpeed,
        wiggleSpeed: b.wiggleSpeed,
        hasCrown: b.hasCrown,
        hasGlow: b.hasGlow,
        hasDivineHalo: b.hasDivineHalo,
        hasEternalRings: b.hasEternalRings,
      };

      await tx.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('fish_species_shadows', $1, now())
         ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
        [JSON.stringify(current)],
      );

      await audit(tx, admin.id, 'fish_shadow_species.update', 'fish_species_shadow', id, prev, current[id]);

      const avgSize = (baseFish.minSizeCm + baseFish.maxSizeCm) / 2;
      const defaultTier = getFishShadowTier(avgSize, baseFish.rarity, baseFish.habitat);
      const defaultCfg = SHADOW_TIER_CONFIG[defaultTier];

      return {
        id,
        fishName: baseFish.name,
        defaultTier,
        customShadow: current[id],
        isShadowOverridden: true,
        lengthPx: current[id].lengthPx ?? defaultCfg.lengthPx,
        widthPx: current[id].widthPx ?? defaultCfg.widthPx,
        swimSpeed: current[id].swimSpeed ?? defaultCfg.swimSpeed,
        wiggleSpeed: current[id].wiggleSpeed ?? defaultCfg.wiggleSpeed,
        hasCrown: current[id].hasCrown ?? defaultCfg.hasCrown ?? false,
        hasGlow: current[id].hasGlow ?? defaultCfg.hasGlow ?? false,
        hasDivineHalo: current[id].hasDivineHalo ?? defaultCfg.hasDivineHalo ?? false,
        hasEternalRings: current[id].hasEternalRings ?? defaultCfg.hasEternalRings ?? false,
      };
    });
  });

  app.delete('/admin/fish/:id/shadow', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().max(60) }).parse(req.params);
    const baseFish = FISH.find((f) => f.id === id);
    if (!baseFish) throw notFound('Fish species not found.');

    return withTx(ctx.db, async (tx) => {
      const r = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fish_species_shadows' FOR UPDATE`,
      );
      const current = parseFishShadowOverrides(r.rows[0]?.value);
      const prev = current[id] ?? null;
      if (prev) {
        delete current[id];
        await tx.query(
          `INSERT INTO settings (key, value, updated_at)
           VALUES ('fish_species_shadows', $1, now())
           ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, updated_at = now()`,
          [JSON.stringify(current)],
        );
        await audit(tx, admin.id, 'fish_shadow_species.reset', 'fish_species_shadow', id, prev, null);
      }

      const avgSize = (baseFish.minSizeCm + baseFish.maxSizeCm) / 2;
      const defaultTier = getFishShadowTier(avgSize, baseFish.rarity, baseFish.habitat);
      const defaultCfg = SHADOW_TIER_CONFIG[defaultTier];

      return {
        id,
        fishName: baseFish.name,
        defaultTier,
        customShadow: null,
        isShadowOverridden: false,
        lengthPx: defaultCfg.lengthPx,
        widthPx: defaultCfg.widthPx,
        swimSpeed: defaultCfg.swimSpeed,
        wiggleSpeed: defaultCfg.wiggleSpeed,
        hasCrown: defaultCfg.hasCrown ?? false,
        hasGlow: defaultCfg.hasGlow ?? false,
      };
    });
  });

  app.delete('/admin/fish/shadow-species', async (req) => {
    const admin = requireAdmin(req);
    return withTx(ctx.db, async (tx) => {
      await tx.query(`DELETE FROM settings WHERE key = 'fish_species_shadows'`);
      await audit(tx, admin.id, 'fish_shadow_species.reset_all', 'fish_species_shadow', 'all', null, null);
      return { success: true };
    });
  });

  const fishingBehaviorInput = z
    .object({
      minNibbles: z.number().int().min(0).max(15),
      maxNibbles: z.number().int().min(0).max(15),
      nibbleIntervalMinMs: z.number().int().min(200).max(10000),
      nibbleIntervalMaxMs: z.number().int().min(200).max(10000),
      shadowDelayMinMs: z.number().int().min(500).max(60000),
      shadowDelayMaxMs: z.number().int().min(500).max(60000),
      retreatDistancePx: z.number().min(30).max(300),
      dashSpeedFactor: z.number().min(0.2).max(5.0),
      enableFakeout: z.boolean().optional(),
    })
    .refine((d) => d.minNibbles <= d.maxNibbles, {
      message: 'minNibbles must be <= maxNibbles',
      path: ['minNibbles'],
    })
    .refine((d) => d.nibbleIntervalMinMs <= d.nibbleIntervalMaxMs, {
      message: 'nibbleIntervalMinMs must be <= nibbleIntervalMaxMs',
      path: ['nibbleIntervalMinMs'],
    })
    .refine((d) => d.shadowDelayMinMs <= d.shadowDelayMaxMs, {
      message: 'shadowDelayMinMs must be <= shadowDelayMaxMs',
      path: ['shadowDelayMinMs'],
    });

  app.get('/admin/fishing/behavior', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{ value: unknown }>(
      `SELECT value FROM settings WHERE key = 'fishing_behavior_config'`,
    );
    const raw = r.rows[0]?.value;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const isOverridden = Boolean(parsed && typeof parsed === 'object');
    const config: FishingBehaviorConfig = {
      ...DEFAULT_FISHING_BEHAVIOR_CONFIG,
      ...(isOverridden ? (parsed as Partial<FishingBehaviorConfig>) : {}),
    };
    return { config, isOverridden, defaults: DEFAULT_FISHING_BEHAVIOR_CONFIG };
  });

  app.put('/admin/fishing/behavior', async (req) => {
    const admin = requireAdmin(req);
    const b = fishingBehaviorInput.parse(req.body);
    return withTx(ctx.db, async (tx) => {
      const prevRes = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fishing_behavior_config' FOR UPDATE`,
      );
      const prev = prevRes.rows[0]?.value ?? null;
      await tx.query(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('fishing_behavior_config', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
        [JSON.stringify(b)],
      );
      await audit(tx, admin.id, 'fishing_behavior.update', 'fishing_behavior', 'global', prev, b);
      return { config: b, isOverridden: true, defaults: DEFAULT_FISHING_BEHAVIOR_CONFIG };
    });
  });

  app.delete('/admin/fishing/behavior', async (req) => {
    const admin = requireAdmin(req);
    return withTx(ctx.db, async (tx) => {
      const prevRes = await tx.query<{ value: unknown }>(
        `SELECT value FROM settings WHERE key = 'fishing_behavior_config' FOR UPDATE`,
      );
      const prev = prevRes.rows[0]?.value ?? null;
      await tx.query(`DELETE FROM settings WHERE key = 'fishing_behavior_config'`);
      await audit(tx, admin.id, 'fishing_behavior.reset', 'fishing_behavior', 'global', prev, null);
      return {
        config: DEFAULT_FISHING_BEHAVIOR_CONFIG,
        isOverridden: false,
        defaults: DEFAULT_FISHING_BEHAVIOR_CONFIG,
      };
    });
  });

  // ── Mythic Fish Live Event Control (Livestream Admin Only) ──
  app.get('/admin/fishing/mythic-event', async (req) => {
    requireAdmin(req);
    return mythicFish.getActiveMythicFish(ctx);
  });

  app.post('/admin/fishing/mythic-event/summon', async (req) => {
    const admin = requireAdmin(req);
    const b = z
      .object({
        speciesId: z.string().min(1).max(80),
        roomKind: z.enum(['town', 'ocean']).default('ocean'),
        title: z.string().trim().max(120).optional(),
        durationSeconds: z.number().int().min(60).max(3600).default(600),
        rewardMultiplier: z.number().min(1).max(10).default(2),
        weakenOnSnap: z.boolean().default(true),
        guaranteedGiantSize: z.boolean().default(true),
        shadowLengthPx: z.number().positive().max(10000).optional(),
        shadowWidthPx: z.number().positive().max(5000).optional(),
        hasCrown: z.boolean().optional(),
        hasGlow: z.boolean().optional(),
        hasDivineHalo: z.boolean().optional(),
        hasEternalRings: z.boolean().optional(),
      })
      .parse(req.body);

    const active = await mythicFish.summonMythicFish(ctx, admin.id, b);
    await audit(ctx.db, admin.id, 'mythic_fish.summon', 'mythic_fish', active.eventId, null, b);
    return { active };
  });

  app.delete('/admin/fishing/mythic-event', async (req) => {
    const admin = requireAdmin(req);
    const res = await mythicFish.dismissMythicFish(ctx);
    if (res.dismissed && res.eventId) {
      await audit(ctx.db, admin.id, 'mythic_fish.dismiss', 'mythic_fish', res.eventId, null, null);
    }
    return res;
  });

  app.post('/admin/events/schedule', async (req) => {
    const admin = requireAdmin(req);
    const b = z.object({ startInSeconds: z.number().int().min(10).max(3600) }).parse(req.body);
    const ev = await scheduleNext(ctx, b.startInSeconds * 1000);
    if (!ev) throw badRequest('event_open', 'An event is already scheduled or running.');
    await audit(ctx.db, admin.id, 'event.schedule', 'event', ev.id, null, { startsAt: ev.starts_at });
    return { id: ev.id, startsAt: ev.starts_at.toISOString() };
  });

  app.post('/admin/events/:id/finish', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await finishEvent(ctx, id);
    await audit(ctx.db, admin.id, 'event.finish', 'event', id, null, null);
    return { ok: true };
  });

  // ---------------------------------------------------------------- players, keys, ledger
  app.get('/admin/players', async (req) => {
    requireAdmin(req);
    const q = z.object({ q: z.string().trim().max(100).default('') }).parse(req.query);
    const escaped = escapeLikePattern(q.q);
    const r = await ctx.db.query<{
      id: string;
      email: string;
      display_name: string;
      role: string;
      status: string;
      trust_score: number;
      coin: number;
      fame: number;
      ai_credit_cents: number;
      created_at: Date;
      last_login_at: Date | null;
      email_verified: boolean;
      email_verified_at: Date | null;
    }>(
      `SELECT u.id, u.email, p.display_name, u.role, u.status, u.trust_score, b.coin, p.fame, b.ai_credit_cents, u.created_at, u.last_login_at,
              coalesce(u.email_verified, true) AS email_verified, u.email_verified_at
         FROM users u JOIN profiles p ON p.user_id = u.id JOIN balances b ON b.user_id = u.id
        WHERE $1 = '' OR u.email ILIKE '%' || $2 || '%' ESCAPE '\\' OR p.display_name ILIKE '%' || $2 || '%' ESCAPE '\\' OR u.id::text = $1
        ORDER BY u.created_at DESC LIMIT 50`,
      [q.q, escaped],
    );
    const presence = await getPresence(
      ctx.redis,
      r.rows.map((u) => u.id),
    );
    return r.rows.map((u) => {
      const pres = presence.get(u.id);
      return {
        ...u,
        created_at: u.created_at.toISOString(),
        last_login_at: u.last_login_at?.toISOString() ?? null,
        email_verified: u.email_verified,
        email_verified_at: u.email_verified_at?.toISOString() ?? null,
        online: presence.has(u.id),
        room: pres?.roomLabel ?? null,
      };
    });
  });

  app.post('/admin/players/:id/coin', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z
      .object({
        action: z.enum(['add', 'subtract', 'set']),
        amount: z.number().int().min(0).max(1_000_000_000),
        reason: z.string().trim().max(200).default('admin_adjust'),
      })
      .parse(req.body);

    const result = await withTx(ctx.db, async (tx) => {
      const current = await tx.query<{ coin: number }>(
        'SELECT coin FROM balances WHERE user_id = $1 FOR UPDATE',
        [id],
      );
      if (!current.rows[0]) throw notFound('Player not found.');
      const curCoin = current.rows[0].coin;

      let delta = 0;
      if (b.action === 'add') {
        delta = b.amount;
      } else if (b.action === 'subtract') {
        if (b.amount > curCoin) {
          throw badRequest(
            'insufficient_coin',
            `Không thể trừ ${b.amount} xu vì người chơi hiện chỉ có ${curCoin} xu.`,
          );
        }
        delta = -b.amount;
      } else if (b.action === 'set') {
        delta = b.amount - curCoin;
      }

      if (delta === 0) {
        return { previousCoin: curCoin, newCoin: curCoin, delta: 0 };
      }

      const leg = await postLedger(tx, {
        userId: id,
        currency: 'coin',
        amount: delta,
        reason: 'admin_adjust',
        metadata: {
          adminId: admin.id,
          adminEmail: admin.email,
          action: b.action,
          requestedAmount: b.amount,
          note: b.reason || 'Admin điều chỉnh số dư',
        },
      });

      await audit(
        tx,
        admin.id,
        'player.coin_adjust',
        'user',
        id,
        { coin: curCoin },
        { coin: leg.balanceAfter, delta, action: b.action, note: b.reason },
      );

      return {
        previousCoin: curCoin,
        newCoin: leg.balanceAfter,
        delta,
      };
    });

    return {
      ok: true,
      ...result,
    };
  });

  app.post('/admin/players/:id/status', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z
      .object({
        status: z.enum(['active', 'suspended']),
        trustScore: z.number().int().min(0).max(100).optional(),
      })
      .parse(req.body);
    if (id === admin.id) throw badRequest('self', 'You cannot change your own status.');
    await withTx(ctx.db, async (tx) => {
      const prev = await tx.query<{ status: string; trust_score: number; role: string }>(
        'SELECT status, trust_score, role FROM users WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!prev.rows[0]) throw notFound('Player not found.');
      if (prev.rows[0].role === 'admin') {
        throw forbidden('Không thể thay đổi trạng thái tài khoản Quản trị viên khác.');
      }
      await tx.query('UPDATE users SET status = $2, trust_score = coalesce($3, trust_score) WHERE id = $1', [
        id,
        b.status,
        b.trustScore ?? null,
      ]);
      if (b.status === 'suspended') await tx.query('DELETE FROM sessions WHERE user_id = $1', [id]);
      await audit(
        tx,
        admin.id,
        b.status === 'suspended' ? 'player.suspend' : 'player.update',
        'user',
        id,
        { status: prev.rows[0].status, trust_score: prev.rows[0].trust_score },
        b,
      );
    });
    if (b.status === 'suspended') {
      await invalidateUserSessionCache(ctx.redis, id);
      await ctx.redis.publish('player:kick', JSON.stringify({ userId: id }));
    }
    return { ok: true };
  });

  app.delete('/admin/players/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);

    if (id === admin.id) {
      throw badRequest('self', 'Bạn không thể tự xóa tài khoản của chính mình.');
    }

    return withTx(ctx.db, async (tx) => {
      const prev = await tx.query<{ id: string; email: string; role: string }>(
        'SELECT id, email, role FROM users WHERE id = $1 FOR UPDATE',
        [id],
      );
      const user = prev.rows[0];
      if (!user) throw notFound('Không tìm thấy người chơi.');
      if (user.role === 'admin') {
        throw forbidden('Không thể xóa tài khoản Quản trị viên (Admin).');
      }

      await invalidateUserSessionCache(ctx.redis, id);
      await ctx.redis.publish('player:kick', JSON.stringify({ userId: id }));
      await ctx.redis.hdel('presence:online', id);
      await ctx.redis.hdel('positions', id);

      await tx.query('UPDATE admin_audit_log SET admin_user_id = NULL WHERE admin_user_id = $1', [id]);
      await tx.query('UPDATE abuse_flags SET resolved_by = NULL WHERE resolved_by = $1', [id]);
      await tx.query('DELETE FROM users WHERE id = $1', [id]);

      await audit(tx, admin.id, 'player.delete', 'user', id, user, null);

      return { ok: true, id };
    });
  });

  app.post('/admin/players/:id/verify-email', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ verified: z.boolean() }).parse(req.body);

    const updated = await withTx(ctx.db, async (tx) => {
      const prev = await tx.query<{ id: string; email: string; email_verified: boolean }>(
        'SELECT id, email, coalesce(email_verified, true) AS email_verified FROM users WHERE id = $1 FOR UPDATE',
        [id],
      );
      const user = prev.rows[0];
      if (!user) throw notFound('Không tìm thấy người chơi.');

      await tx.query(
        'UPDATE users SET email_verified = $2, email_verified_at = (CASE WHEN $2 THEN now() ELSE NULL END) WHERE id = $1',
        [id, body.verified],
      );

      if (!body.verified) {
        await tx.query('DELETE FROM sessions WHERE user_id = $1', [id]);
        await invalidateUserSessionCache(ctx.redis, id);
      }

      await audit(
        tx,
        admin.id,
        body.verified ? 'player.email_verified' : 'player.email_unverified',
        'user',
        id,
        { email_verified: user.email_verified },
        { email_verified: body.verified },
      );

      return user;
    });

    if (!body.verified) {
      // Perform Redis kick + SMTP delivery AFTER committing the transaction so DB row locks are never held on I/O.
      await ctx.redis.publish(
        'player:kick',
        JSON.stringify({ userId: id, reason: 'email_unverified', email: updated.email }),
      );
      await ctx.redis.hdel('presence:online', id);
      await ctx.redis.hdel('positions', id);

      const otpCode = generateSecureOtp();
      await storeOtpCode(ctx, updated.email, otpCode, 600);
      try {
        await ctx.mailer.sendOtpEmail(updated.email, otpCode);
      } catch (err) {
        ctx.log.warn({ err, email: updated.email }, 'Auto OTP send failed on admin unverify');
      }
    }

    return { ok: true, email_verified: body.verified };
  });

  app.post('/admin/players/:id/send-verification-email', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);

    const r = await ctx.db.query<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = $1', [
      id,
    ]);
    const user = r.rows[0];
    if (!user) throw notFound('Không tìm thấy người chơi.');

    const otpCode = generateSecureOtp();
    await storeOtpCode(ctx, user.email, otpCode, 600);

    try {
      const sent = await ctx.mailer.sendOtpEmail(user.email, otpCode);
      if (!sent) throw new Error('Mailer returned false (SMTP unconfigured or failed)');
    } catch (err) {
      ctx.log.error({ err, email: user.email }, 'Failed to deliver re-verification OTP email');
      throw new AppError(
        500,
        'email_delivery_failed',
        'Không thể gửi email OTP. Vui lòng kiểm tra lại cấu hình SMTP.',
      );
    }

    await audit(ctx.db, admin.id, 'player.reverification_email_sent', 'user', id, null, {
      email: user.email,
    });

    return { ok: true, message: `Đã gửi mã xác thực lại tới email ${user.email}.` };
  });

  app.get('/admin/keys', async (req) => {
    requireAdmin(req);
    const q = z
      .object({ q: z.string().trim().max(100).default(''), status: z.string().max(20).default('') })
      .parse(req.query);
    const escaped = escapeLikePattern(q.q);
    const r = await ctx.db.query<ai.KeyRow & { display_name: string; email: string; requests: number }>(
      `SELECT k.*, p.display_name, u.email,
              (SELECT coalesce(sum(request_count), 0)::int FROM ai_usage_ledger l WHERE l.player_ai_key_id = k.id) AS requests
         FROM player_ai_keys k JOIN profiles p ON p.user_id = k.user_id JOIN users u ON u.id = k.user_id
        WHERE k.status <> 'failed'
          AND ($1 = '' OR u.email ILIKE '%' || $3 || '%' ESCAPE '\\' OR p.display_name ILIKE '%' || $3 || '%' ESCAPE '\\' OR k.id::text = $1 OR k.key_hint = $1)
          AND ($2 = '' OR k.status = $2)
        ORDER BY k.created_at DESC LIMIT 100`,
      [q.q, q.status, escaped],
    );
    const models = await ai.modelMap(ctx.db);
    return r.rows.map((k) => ({
      ...ai.publicKey(k, models),
      userId: k.user_id,
      displayName: k.display_name,
      email: k.email,
      requests: k.requests,
    }));
  });

  app.post('/admin/keys/:id/suspend', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z
      .object({ suspended: z.boolean(), reason: z.string().trim().max(200).default('') })
      .parse(req.body);
    const { before, after } = await ai.setKeySuspended(ctx, id, b.suspended, b.reason || null);
    await audit(
      ctx.db,
      admin.id,
      b.suspended ? 'key.suspend' : 'key.unsuspend',
      'player_ai_key',
      id,
      { status: before.status },
      { status: after.status, reason: b.reason },
    );
    return { ok: true };
  });

  app.post('/admin/keys/:id/revoke', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const key = await ai.revokeKey(ctx, admin.id, id, 'admin');
    await audit(ctx.db, admin.id, 'key.revoke', 'player_ai_key', id, null, { status: key.status });
    return { ok: true };
  });

  app.post('/admin/usage/sync', async (req) => {
    requireAdmin(req);
    return ai.syncUsage(ctx);
  });

  app.get('/admin/ledger', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        user: z.string().trim().max(100).default(''),
        reason: z.string().trim().max(60).default(''),
        currency: z.enum(['', 'coin', 'fame', 'ai_credit']).default(''),
        before: z.coerce.number().int().optional(),
      })
      .parse(req.query);
    const escapedUser = escapeLikePattern(q.user);
    const r = await ctx.db.query<{
      id: number;
      user_id: string;
      display_name: string;
      currency: string;
      amount: number;
      balance_after: number;
      reason_type: string;
      reference_id: string | null;
      metadata: unknown;
      created_at: Date;
    }>(
      `SELECT l.id, l.user_id, p.display_name, l.currency, l.amount, l.balance_after, l.reason_type, l.reference_id, l.metadata, l.created_at
         FROM ledger_entries l JOIN profiles p ON p.user_id = l.user_id JOIN users u ON u.id = l.user_id
        WHERE ($1 = '' OR u.email ILIKE '%' || $5 || '%' ESCAPE '\\' OR p.display_name ILIKE '%' || $5 || '%' ESCAPE '\\' OR l.user_id::text = $1)
          AND ($2 = '' OR l.reason_type = $2) AND ($3 = '' OR l.currency = $3) AND ($4::bigint IS NULL OR l.id < $4)
        ORDER BY l.id DESC LIMIT 100`,
      [q.user, q.reason, q.currency, q.before ?? null, escapedUser],
    );
    return r.rows.map((e) => ({ ...e, created_at: e.created_at.toISOString() }));
  });

  app.get('/admin/redemptions', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{
      id: string;
      kind: string;
      status: string;
      source_coin: number;
      ai_credit_cents: number;
      quota_cents: number;
      failure_reason: string | null;
      display_name: string;
      created_at: Date;
    }>(
      `SELECT r.id, r.kind, r.status, r.source_coin, r.ai_credit_cents, r.quota_cents, r.failure_reason, p.display_name, r.created_at
         FROM ai_redemptions r JOIN profiles p ON p.user_id = r.user_id ORDER BY r.created_at DESC LIMIT 100`,
    );
    return r.rows.map((x) => ({ ...x, created_at: x.created_at.toISOString() }));
  });

  app.get('/admin/usage', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{
      day: Date;
      model_id: string;
      requests: number;
      input_tokens: number;
      output_tokens: number;
      cost_usd: number;
    }>(
      `SELECT usage_window AS day, model_id, sum(request_count)::int AS requests, sum(input_tokens)::bigint AS input_tokens,
              sum(output_tokens)::bigint AS output_tokens, sum(cost_usd)::float AS cost_usd
         FROM ai_usage_ledger WHERE usage_window > now() - interval '30 days'
        GROUP BY usage_window, model_id ORDER BY usage_window DESC, model_id`,
    );
    return r.rows.map((u) => ({ ...u, day: u.day.toISOString().slice(0, 10) }));
  });

  app.get('/admin/audit', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{
      id: number;
      action: string;
      entity_type: string;
      entity_id: string | null;
      before_json: unknown;
      after_json: unknown;
      created_at: Date;
      admin: string | null;
    }>(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.before_json, a.after_json, a.created_at, p.display_name AS admin
         FROM admin_audit_log a LEFT JOIN profiles p ON p.user_id = a.admin_user_id ORDER BY a.id DESC LIMIT 200`,
    );
    return r.rows.map((x) => ({ ...x, created_at: x.created_at.toISOString() }));
  });

  app.get('/admin/flags', async (req) => {
    requireAdmin(req);
    const q = z
      .object({ status: z.enum(['open', 'confirmed', 'dismissed']).default('open') })
      .parse(req.query);
    const r = await ctx.db.query<{
      id: string;
      user_id: string;
      display_name: string;
      type: string;
      severity: string;
      score: number;
      status: string;
      metadata: unknown;
      created_at: Date;
      trust_score: number;
    }>(
      `SELECT f.id, f.user_id, p.display_name, f.type, f.severity, f.score, f.status, f.metadata, f.created_at, u.trust_score
         FROM abuse_flags f JOIN profiles p ON p.user_id = f.user_id JOIN users u ON u.id = f.user_id
        WHERE f.status = $1 ORDER BY f.created_at DESC LIMIT 100`,
      [q.status],
    );
    return r.rows.map((x) => ({ ...x, created_at: x.created_at.toISOString() }));
  });

  app.post('/admin/flags/:id/resolve', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z
      .object({ status: z.enum(['confirmed', 'dismissed']), restoreTrust: z.boolean().default(false) })
      .parse(req.body);
    await withTx(ctx.db, async (tx) => {
      const f = await tx.query<{ user_id: string; status: string; severity: string }>(
        'SELECT user_id, status, severity FROM abuse_flags WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (!f.rows[0]) throw notFound('Flag not found.');
      await tx.query(
        'UPDATE abuse_flags SET status = $2, resolved_at = now(), resolved_by = $3 WHERE id = $1',
        [id, b.status, admin.id],
      );
      if (b.status === 'dismissed' && b.restoreTrust) {
        const restore = f.rows[0].severity === 'high' ? 30 : f.rows[0].severity === 'medium' ? 10 : 0;
        await tx.query('UPDATE users SET trust_score = LEAST(100, trust_score + $2) WHERE id = $1', [
          f.rows[0].user_id,
          restore,
        ]);
      }
      await audit(tx, admin.id, `flag.${b.status}`, 'abuse_flag', id, { status: f.rows[0].status }, b);
    });
    return { ok: true };
  });

  app.get('/admin/reports', async (req) => {
    requireAdmin(req);
    const r = await ctx.db.query<{
      id: string;
      reason: string;
      details: string;
      status: string;
      created_at: Date;
      reporter: string;
      target: string;
      target_id: string;
      context: unknown;
    }>(
      `SELECT r.id, r.reason, r.details, r.status, r.created_at, a.display_name AS reporter, b.display_name AS target, r.target_id, r.context
         FROM reports r JOIN profiles a ON a.user_id = r.reporter_id JOIN profiles b ON b.user_id = r.target_id
        ORDER BY (r.status = 'open') DESC, r.created_at DESC LIMIT 100`,
    );
    return r.rows.map((x) => ({ ...x, created_at: x.created_at.toISOString() }));
  });

  app.post('/admin/reports/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const b = z.object({ status: z.enum(['reviewed', 'dismissed']) }).parse(req.body);
    await ctx.db.query('UPDATE reports SET status = $2 WHERE id = $1', [id, b.status]);
    await audit(ctx.db, admin.id, `report.${b.status}`, 'report', id, null, b);
    return { ok: true };
  });

  // ---------------------------------------------------------------- security & anti-DDoS telemetry
  app.get('/admin/security/overview', async (req) => {
    requireAdmin(req);
    const q = z.object({ window: z.enum(['15m', '1h', '24h']).default('1h') }).parse(req.query);
    return getSecurityOverview(ctx, q.window);
  });

  app.get('/admin/security/blocks', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        type: z.enum(['all', 'ip', 'user', 'lockout', 'mute']).default('all'),
        q: z.string().trim().max(100).default(''),
      })
      .parse(req.query);
    return listActiveBlocks(ctx, q);
  });

  app.get('/admin/security/events', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        category: z.string().trim().max(60).default(''),
        severity: z.enum(['', 'low', 'medium', 'high', 'critical']).default(''),
        limit: z.coerce.number().int().min(1).max(200).default(100),
      })
      .parse(req.query);
    return listSecurityEvents(ctx, {
      category: q.category || undefined,
      severity: q.severity || undefined,
      limit: q.limit,
    });
  });

  app.post('/admin/security/blocks', async (req, reply) => {
    const admin = requireAdmin(req);
    const b = z
      .object({
        targetType: z.enum(['ip', 'user', 'mute']),
        target: z.string().trim().min(1).max(128),
        durationSec: z
          .number()
          .int()
          .min(60)
          .max(30 * 86_400),
        reason: z.string().trim().min(1).max(200),
        kickSessions: z.boolean().optional(),
      })
      .parse(req.body);

    let resolvedTarget = b.target;
    if (b.targetType === 'ip') {
      resolvedTarget = normalizeIp(b.target);
      if (!net.isIP(resolvedTarget)) {
        throw badRequest('invalid_ip', 'Địa chỉ IP không hợp lệ.');
      }
      const adminIp = req.clientIp ?? resolveClientIp(req, ctx.config);
      if (resolvedTarget === adminIp) {
        throw badRequest('self_block', 'Không thể tự chặn địa chỉ IP hiện tại của chính bạn.');
      }
    } else {
      // Allow admin to specify user UUID, email, or displayName for Zero-Dead-Ends convenience.
      let targetUser: { id: string; role: string } | undefined;
      if (z.string().uuid().safeParse(b.target).success) {
        const uRes = await ctx.db.query<{ id: string; role: string }>(
          'SELECT id, role FROM users WHERE id = $1',
          [b.target],
        );
        targetUser = uRes.rows[0];
      } else {
        const uRes = await ctx.db.query<{ id: string; role: string }>(
          `SELECT u.id, u.role FROM users u JOIN profiles p ON p.user_id = u.id
            WHERE lower(u.email) = lower($1) OR lower(p.display_name) = lower($1) LIMIT 1`,
          [b.target],
        );
        targetUser = uRes.rows[0];
      }
      if (!targetUser) throw notFound('Không tìm thấy tài khoản người chơi này.');
      if (targetUser.id === admin.id || targetUser.role === 'admin') {
        throw forbidden('Không thể chặn hoặc tắt chat tài khoản Quản trị viên.');
      }
      resolvedTarget = targetUser.id;
    }

    const block = await createSecurityBlock(ctx, {
      targetType: b.targetType,
      target: resolvedTarget,
      durationSec: b.durationSec,
      reason: b.reason,
      createdBy: admin.email,
      kickSessions: b.kickSessions,
    });
    await audit(ctx.db, admin.id, `security.block.${b.targetType}`, 'security_block', resolvedTarget, null, {
      durationSec: b.durationSec,
      reason: b.reason,
    });
    return reply.status(201).send({ block });
  });

  app.delete('/admin/security/blocks/:targetType/:target', async (req) => {
    const admin = requireAdmin(req);
    const params = z
      .object({
        targetType: z.enum(['ip', 'user', 'lockout', 'mute']),
        target: z.string().min(1).max(200),
      })
      .parse(req.params);
    const decodedTarget = decodeURIComponent(params.target);
    const removed = await removeSecurityBlock(ctx, params.targetType, decodedTarget, admin.email);
    await audit(
      ctx.db,
      admin.id,
      `security.unblock.${params.targetType}`,
      'security_block',
      decodedTarget,
      null,
      { removed },
    );
    return { ok: true, removed };
  });
}
