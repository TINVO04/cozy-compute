-- ============================================================================
-- Migration 0017: Cozy Farm Full Playable Overhaul
-- - 5-step onboarding tutorial state & idempotent reward claims
-- - Classic Stardew watering can charge tank (refillable at Ancient Well / Pond)
-- - Monotonic accumulated crop growth (eliminates jump/regress exploits)
-- - Artisan exact consumed-quality ledger (prevents cancel quality downgrade)
-- - Daily order reroll tracking & helper offline catch-up report storage
-- - Safe backfill for legacy pre-2.0 farms (preserves 100% of existing assets)
-- ============================================================================

ALTER TABLE farms
  ADD COLUMN IF NOT EXISTS tutorial_step SMALLINT NOT NULL DEFAULT 0
    CHECK (tutorial_step >= 0 AND tutorial_step <= 5),
  ADD COLUMN IF NOT EXISTS tutorial_claimed_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS watering_can_charges SMALLINT NOT NULL DEFAULT 24
    CHECK (watering_can_charges >= 0 AND watering_can_charges <= 200),
  ADD COLUMN IF NOT EXISTS daily_order_reroll_date DATE,
  ADD COLUMN IF NOT EXISTS daily_order_reroll_count SMALLINT NOT NULL DEFAULT 0
    CHECK (daily_order_reroll_count >= 0),
  ADD COLUMN IF NOT EXISTS last_offline_report JSONB;

-- Existing progressed farms (farm_level >= 2) are already past beginner onboarding.
UPDATE farms
SET tutorial_step = 5
WHERE farm_level >= 2 AND tutorial_step = 0;

-- Ensure existing farms have unlocked_zones (text[]) consistent with any already-unlocked plots.
UPDATE farms f
SET unlocked_zones = (
  SELECT ARRAY(
    SELECT DISTINCT z
    FROM (
      SELECT unnest(COALESCE(f.unlocked_zones, ARRAY['homestead', 'field_starter']::text[])) AS z
      UNION
      SELECT CASE
        WHEN fp.plot_index BETWEEN 0 AND 11 THEN 'field_starter'
        WHEN fp.plot_index BETWEEN 12 AND 23 THEN 'field_meadow'
        WHEN fp.plot_index BETWEEN 24 AND 35 THEN 'field_river'
        WHEN fp.plot_index BETWEEN 36 AND 47 THEN 'field_terrace'
        WHEN fp.plot_index BETWEEN 48 AND 59 THEN 'greenhouse'
        WHEN fp.plot_index BETWEEN 60 AND 67 THEN 'valley_flower_terrace'
        ELSE 'valley_highland_terrace'
      END AS z
      FROM farm_plots fp
      WHERE fp.farm_id = f.id AND fp.is_unlocked = TRUE
    ) sub
    ORDER BY z
  )
)
WHERE EXISTS (
  SELECT 1 FROM farm_plots fp
  WHERE fp.farm_id = f.id AND fp.is_unlocked = TRUE AND fp.plot_index >= 12
);

-- Monotonic crop growth accumulation (eliminates late-water/fertilizer snap & rain-stop regression).
ALTER TABLE farm_plots
  ADD COLUMN IF NOT EXISTS growth_accumulated_sec DOUBLE PRECISION NOT NULL DEFAULT 0
    CHECK (growth_accumulated_sec >= 0),
  ADD COLUMN IF NOT EXISTS growth_updated_at TIMESTAMPTZ;

-- Initialize growth_updated_at for currently growing plots so existing crops continue smoothly.
UPDATE farm_plots
SET growth_updated_at = planted_at
WHERE crop_id IS NOT NULL AND planted_at IS NOT NULL AND growth_updated_at IS NULL;

-- Store exact consumed ingredient quality breakdown on artisan jobs so cancel restores 100% original tiers.
ALTER TABLE farm_artisan_jobs
  ADD COLUMN IF NOT EXISTS consumed_inputs JSONB NOT NULL DEFAULT '[]'::jsonb;
