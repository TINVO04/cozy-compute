import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAVE_TROPHY_SEEDS,
  DAILY_REWARD_ITEM_SEEDS,
  DEFAULT_ACTIVITY_CONFIG,
  HORROR_ACTIVITY_DEFAULT_CONFIG,
  HORROR_CONFIG,
  HORROR_REWARD_ITEM_SEEDS,
  INTERIOR_ACTIVITY_DEFAULT_CONFIGS,
  ITEM_SEEDS,
} from '@cozy/game-data';
import type { Db, Queryable } from './db.js';
import { DEFAULT_SETTINGS } from './settings.js';

const INLINE_MIGRATIONS: readonly { name: string; sql: string }[] = [
  {
    name: '0009_daily_quests_and_interiors',
    sql: `
      CREATE TABLE IF NOT EXISTS daily_quest_claims (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_key date NOT NULL,
        quest_id text NOT NULL,
        activity_points integer NOT NULL CHECK (activity_points > 0),
        coin_awarded integer NOT NULL CHECK (coin_awarded >= 0),
        fame_awarded integer NOT NULL CHECK (fame_awarded >= 0),
        claimed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day_key, quest_id)
      );

      CREATE TABLE IF NOT EXISTS daily_chest_claims (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_key date NOT NULL,
        milestone integer NOT NULL CHECK (milestone IN (25, 50, 75, 100)),
        coin_awarded integer NOT NULL CHECK (coin_awarded >= 0),
        fame_awarded integer NOT NULL CHECK (fame_awarded >= 0),
        bonus_item_id text,
        claimed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day_key, milestone)
      );

      CREATE TABLE IF NOT EXISTS daily_streaks (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        current_streak integer NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
        best_streak integer NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
        cycle_started_day date,
        last_qualified_day date,
        grace_shields integer NOT NULL DEFAULT 1 CHECK (grace_shields >= 0 AND grace_shields <= 3),
        unlocked_titles jsonb NOT NULL DEFAULT '[]'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS daily_streak_milestones (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cycle_started_day date NOT NULL,
        streak_days integer NOT NULL CHECK (streak_days IN (3, 7, 14, 30)),
        coin_awarded integer NOT NULL CHECK (coin_awarded >= 0),
        fame_awarded integer NOT NULL CHECK (fame_awarded >= 0),
        bonus_item_id text,
        reward_title text,
        claimed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, cycle_started_day, streak_days)
      );

      CREATE INDEX IF NOT EXISTS activity_runs_daily_vn_idx
        ON activity_runs (user_id, status, completed_at DESC);
    `,
  },
  {
    name: '0011_cave_v2_dungeon',
    sql: `
      ALTER TABLE cave_accounts DROP CONSTRAINT IF EXISTS cave_accounts_weapon_check;
      ALTER TABLE cave_accounts ADD CONSTRAINT cave_accounts_weapon_check
        CHECK (weapon IN ('training', 'iron', 'crystal', 'ancient', 'flame', 'frost'));
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS obsidian integer NOT NULL DEFAULT 0 CHECK (obsidian >= 0);
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS void_shard integer NOT NULL DEFAULT 0 CHECK (void_shard >= 0);
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS potions integer NOT NULL DEFAULT 2 CHECK (potions >= 0 AND potions <= 10);
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS highest_floor integer NOT NULL DEFAULT 0 CHECK (highest_floor >= 0 AND highest_floor <= 18);
    `,
  },
  {
    name: '0012_security_hardening',
    sql: `
      CREATE TABLE IF NOT EXISTS security_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        source text NOT NULL CHECK (source IN ('api', 'realtime')),
        category text NOT NULL,
        severity text NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
        action text NOT NULL,
        ip text,
        user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        route_or_room text,
        bucket text,
        detail jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS security_events_created_idx ON security_events (created_at DESC);
      CREATE INDEX IF NOT EXISTS security_events_cat_sev_idx ON security_events (category, severity, created_at DESC);
      CREATE INDEX IF NOT EXISTS security_events_ip_idx ON security_events (ip, created_at DESC) WHERE ip IS NOT NULL;
      CREATE INDEX IF NOT EXISTS security_events_user_idx ON security_events (user_id, created_at DESC) WHERE user_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS security_blocks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        target_type text NOT NULL CHECK (target_type IN ('ip', 'user', 'mute')),
        target text NOT NULL,
        reason text NOT NULL DEFAULT '',
        created_by text NOT NULL DEFAULT 'system',
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        UNIQUE (target_type, target)
      );
      CREATE INDEX IF NOT EXISTS security_blocks_active_idx ON security_blocks (target_type, expires_at) WHERE revoked_at IS NULL;

      CREATE INDEX IF NOT EXISTS gameplay_actions_user_created_idx
        ON gameplay_actions (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS sessions_expires_at_idx
        ON sessions (expires_at);
    `,
  },
  {
    // More than swords can be taken into the cave now, and the game's own list says which.
    name: '0019_cave_weapon_kinds',
    sql: `
      ALTER TABLE cave_accounts DROP CONSTRAINT IF EXISTS cave_accounts_weapon_check;
      ALTER TABLE cave_accounts ADD CONSTRAINT cave_accounts_weapon_check CHECK (weapon ~ '^[a-z][a-z_]{1,31}$');
    `,
  },
  {
    name: '0020_outfits',
    sql: `
      CREATE TABLE IF NOT EXISTS outfits (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 12),
        name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 24),
        wear text[] NOT NULL DEFAULT '{}',
        items text[] NOT NULL DEFAULT '{}',
        PRIMARY KEY (user_id, slot)
      );
    `,
  },
  {
    // Essence of gems is found in the cave and only tempers weapons; `temper` says how far each has come.
    name: '0021_cave_expeditions',
    sql: `
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS essence integer NOT NULL DEFAULT 0 CHECK (essence >= 0);
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS temper jsonb NOT NULL DEFAULT '{}'::jsonb;
    `,
  },
  {
    // A meal waiting to be eaten, the book of what was met, and every fall of a guardian, for the day's quest.
    name: '0022_cave_camp',
    sql: `
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS meal text;
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS lore jsonb NOT NULL DEFAULT '{}'::jsonb;
      CREATE TABLE IF NOT EXISTS cave_clears (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id text NOT NULL,
        region smallint NOT NULL CHECK (region BETWEEN 1 AND 6),
        cleared_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, request_id)
      );
      CREATE INDEX IF NOT EXISTS cave_clears_day_idx ON cave_clears (user_id, cleared_at DESC);
    `,
  },
  {
    name: '0023_cave_weekly',
    sql: `
      CREATE TABLE IF NOT EXISTS cave_weekly (
        week date NOT NULL,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ms integer NOT NULL CHECK (ms > 0),
        weapon text NOT NULL,
        finished_at timestamptz NOT NULL DEFAULT now(),
        honoured boolean NOT NULL DEFAULT false,
        PRIMARY KEY (week, user_id)
      );
      CREATE INDEX IF NOT EXISTS cave_weekly_place_idx ON cave_weekly (week, ms, finished_at);
    `,
  },
  {
    // The four techniques somebody takes along, the forms they have learnt, their seals and how deep they have been.
    name: '0024_cave_arts',
    sql: `
      ALTER TABLE cave_accounts ADD COLUMN IF NOT EXISTS arts jsonb NOT NULL DEFAULT '{}'::jsonb;
    `,
  },
  {
    // The weeks of one person are asked for on every way into the cave.
    name: '0025_cave_weekly_user',
    sql: `
      CREATE INDEX IF NOT EXISTS cave_weekly_user_idx ON cave_weekly (user_id, week);
    `,
  },
];

function migrationsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  // src/ in dev, dist/ in production builds: both sit next to ../migrations
  return path.resolve(here, '../migrations');
}

/** Session-scoped advisory lock key serialising migrations across every process sharing the db. */
const MIGRATE_LOCK_KEY = 918_273_645;

export async function migrate(db: Db, log: (msg: string) => void = () => undefined): Promise<void> {
  // The API test harness boots one app (and runs one migrate) per test file, all against the same
  // database in parallel. Concurrent first-run migrations crashed on duplicate CREATE TABLE /
  // `pg_type` keys and duplicate `schema_migrations` inserts; the per-file transaction-scoped
  // advisory lock (`pg_advisory_xact_lock`) serialises the run and is released automatically on
  // commit/rollback, so an aborted process can never orphan the lock and deadlock the suite.
  const dir = migrationsDir();
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATE_LOCK_KEY]);
      // Re-check under the lock — a parallel process may have applied this file just now.
      await client.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
      );
      const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
      if (done.rowCount) {
        await client.query('COMMIT');
        continue;
      }
      const sql = await readFile(path.join(dir, file), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      log(`applied migration ${file}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
  for (const step of INLINE_MIGRATIONS) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATE_LOCK_KEY]);
      const done = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [step.name]);
      if (done.rowCount) {
        await client.query('COMMIT');
        continue;
      }
      await client.query(step.sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [step.name]);
      await client.query('COMMIT');
      log(`applied inline migration ${step.name}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
  await seedReferenceData(db);
}

/** Idempotent reference data. Item catalogue is upserted; admin-tuned configs are only inserted when missing. */
export async function seedReferenceData(db: Queryable): Promise<void> {
  for (const item of ITEM_SEEDS) {
    await db.query(
      `INSERT INTO item_definitions (id, type, slot, name, description, rarity, coin_price, sprite, size_w, size_h, decor)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, slot = EXCLUDED.slot, name = EXCLUDED.name,
         description = EXCLUDED.description, rarity = EXCLUDED.rarity, sprite = EXCLUDED.sprite,
         size_w = EXCLUDED.size_w, size_h = EXCLUDED.size_h, decor = EXCLUDED.decor`,
      [
        item.id,
        item.type,
        item.slot ?? null,
        item.name,
        item.description,
        item.rarity,
        item.coinPrice,
        item.sprite,
        item.size?.w ?? 1,
        item.size?.h ?? 1,
        item.decor ?? 0,
      ],
    );
  }
  // Accessories have found places of their own: what is worn moves along with its item. A place holds one thing, so
  // of two that want the same one, or of one whose place is taken, the other comes off.
  const misplaced = `d.id = i.item_id AND d.type = 'clothing' AND i.equipped_slot IS NOT NULL
        AND d.slot IS NOT NULL AND i.equipped_slot <> d.slot`;
  await db.query(
    `UPDATE inventory_items w SET equipped_slot = m.slot
       FROM (SELECT DISTINCT ON (i.user_id, d.slot) i.user_id, i.item_id, d.slot
               FROM inventory_items i JOIN item_definitions d ON ${misplaced}
              WHERE NOT EXISTS (SELECT 1 FROM inventory_items o WHERE o.user_id = i.user_id AND o.equipped_slot = d.slot)
              ORDER BY i.user_id, d.slot, i.item_id) m
      WHERE w.user_id = m.user_id AND w.item_id = m.item_id`,
  );
  await db.query(
    `UPDATE inventory_items i SET equipped_slot = NULL FROM item_definitions d WHERE ${misplaced}`,
  );
  // Exclusive daily chest / streak & VietProDev horror collectibles (not sold in shop, enabled = false).
  for (const item of [...DAILY_REWARD_ITEM_SEEDS, ...HORROR_REWARD_ITEM_SEEDS, ...CAVE_TROPHY_SEEDS]) {
    await db.query(
      `INSERT INTO item_definitions (id, type, slot, name, description, rarity, coin_price, sprite, size_w, size_h, decor, enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false)
       ON CONFLICT (id) DO NOTHING`,
      [
        item.id,
        item.type,
        item.slot ?? null,
        item.name,
        item.description,
        item.rarity,
        item.coinPrice,
        item.sprite,
        item.size?.w ?? 1,
        item.size?.h ?? 1,
        item.decor ?? 0,
      ],
    );
  }
  for (const [slug, config] of Object.entries(DEFAULT_ACTIVITY_CONFIG)) {
    await db.query(
      `INSERT INTO activities (slug, type, config) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING`,
      [slug, slug.startsWith('event_') ? 'event' : 'job', JSON.stringify(config)],
    );
  }
  for (const [slug, config] of Object.entries(INTERIOR_ACTIVITY_DEFAULT_CONFIGS)) {
    await db.query(
      `INSERT INTO activities (slug, type, config) VALUES ($1, 'job', $2) ON CONFLICT (slug) DO NOTHING`,
      [slug, JSON.stringify(config)],
    );
  }
  await db.query(
    `INSERT INTO activities (slug, type, config) VALUES ($1, 'job', $2) ON CONFLICT (slug) DO NOTHING`,
    [HORROR_CONFIG.rewards.activitySlug, JSON.stringify(HORROR_ACTIVITY_DEFAULT_CONFIG)],
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [
      key,
      JSON.stringify(value),
    ]);
  }
}
