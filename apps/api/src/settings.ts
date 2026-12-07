import { z } from 'zod';
import type { Queryable } from './db.js';

export const aiPolicySchema = z.object({
  redemptionsPaused: z.boolean(),
  coinPerUsd: z.number().int().positive(),
  weeklyPoolCents: z.number().int().nonnegative(),
  rolloverEnabled: z.boolean(),
  perUserMonthlyCapCents: z.number().int().nonnegative(),
  minMintCents: z.number().int().positive(),
  maxMintCents: z.number().int().positive(),
  maxActiveKeys: z.number().int().positive().max(20),
  keyTtlDays: z.number().int().positive().max(365),
  minKeyBudgetCents: z.number().int().positive(),
  minAccountAgeHours: z.number().nonnegative(),
  requireOnboarding: z.boolean(),
  minUniqueActivities: z.number().int().nonnegative(),
  minFame: z.number().int().nonnegative(),
  minTrustScore: z.number().int().min(0).max(100),
  cooldownHours: z.number().nonnegative(),
  keySharingIpThreshold: z.number().int().positive(),
});
export type AiPolicy = z.infer<typeof aiPolicySchema>;

export const eventScheduleSchema = z.object({
  autoSchedule: z.boolean(),
  intervalMinutes: z
    .number()
    .int()
    .min(2)
    .max(24 * 60),
  lobbyMinutes: z.number().min(0.5).max(60),
  durationSeconds: z.number().int().min(30).max(900),
  duckCount: z.number().int().min(1).max(14),
  minPlayers: z.number().int().min(1).max(20),
  maxPlayers: z.number().int().min(2).max(100),
});
export type EventSchedule = z.infer<typeof eventScheduleSchema>;

export const DEFAULT_SETTINGS = {
  ai_policy: {
    redemptionsPaused: process.env.NODE_ENV !== 'test',
    coinPerUsd: 12000,
    weeklyPoolCents: 50000,
    rolloverEnabled: false,
    perUserMonthlyCapCents: 500,
    minMintCents: 25,
    maxMintCents: 500,
    maxActiveKeys: 2,
    keyTtlDays: 30,
    minKeyBudgetCents: 25,
    minAccountAgeHours: 24,
    requireOnboarding: true,
    minUniqueActivities: 3,
    minFame: 50,
    minTrustScore: 50,
    cooldownHours: 12,
    keySharingIpThreshold: 8,
  } satisfies AiPolicy,
  event_schedule: {
    autoSchedule: true,
    intervalMinutes: 15,
    lobbyMinutes: 3,
    durationSeconds: 90,
    duckCount: 8,
    minPlayers: 1,
    maxPlayers: 20,
  } satisfies EventSchedule,
};

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
const schemas = { ai_policy: aiPolicySchema, event_schedule: eventScheduleSchema } as const;

export async function getSetting<K extends SettingKey>(
  q: Queryable,
  key: K,
): Promise<(typeof DEFAULT_SETTINGS)[K]> {
  const r = await q.query<{ value: unknown }>('SELECT value FROM settings WHERE key = $1', [key]);
  const merged = { ...DEFAULT_SETTINGS[key], ...((r.rows[0]?.value as object) ?? {}) };
  return schemas[key].parse(merged) as (typeof DEFAULT_SETTINGS)[K];
}

export function settingSchema(key: SettingKey) {
  return schemas[key];
}

const RAW_SETTING_SQL = {
  world_weather: `SELECT value FROM settings WHERE key = 'world_weather'`,
  fish_sizes: `SELECT value FROM settings WHERE key = 'fish_sizes'`,
  fish_shadow_tiers: `SELECT value FROM settings WHERE key = 'fish_shadow_tiers'`,
  fish_species_shadows: `SELECT value FROM settings WHERE key = 'fish_species_shadows'`,
  fishing_behavior_config: `SELECT value FROM settings WHERE key = 'fishing_behavior_config'`,
} as const;

export type RawSettingKey = keyof typeof RAW_SETTING_SQL;

const rawSettingCache = new Map<string, { value: unknown; expiresAt: number }>();

export async function getCachedRawSetting(
  q: Queryable,
  key: RawSettingKey,
  ttlMs = 30_000,
  bypassCache = false,
): Promise<unknown> {
  const now = Date.now();
  if (!bypassCache) {
    const hit = rawSettingCache.get(key);
    if (hit && now < hit.expiresAt) return hit.value;
  }
  const r = await q.query<{ value: unknown }>(RAW_SETTING_SQL[key]);
  const value = r.rows[0]?.value;
  if (!bypassCache) {
    rawSettingCache.set(key, { value, expiresAt: now + ttlMs });
  }
  return value;
}

export function invalidateRawSetting(key?: RawSettingKey): void {
  if (key) {
    rawSettingCache.delete(key);
  } else {
    rawSettingCache.clear();
  }
}
