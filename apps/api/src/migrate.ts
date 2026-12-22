import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ACTIVITY_CONFIG, ITEM_SEEDS } from '@cozy/game-data';
import type { Db, Queryable } from './db.js';
import { DEFAULT_SETTINGS } from './settings.js';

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
  for (const [slug, config] of Object.entries(DEFAULT_ACTIVITY_CONFIG)) {
    await db.query(
      `INSERT INTO activities (slug, type, config) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING`,
      [slug, slug.startsWith('event_') ? 'event' : 'job', JSON.stringify(config)],
    );
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [
      key,
      JSON.stringify(value),
    ]);
  }
}
