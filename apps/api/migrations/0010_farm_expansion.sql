-- ============================================================================
-- Migration: 0010_farm_expansion.sql
-- Description: Farm ("Nông trại") expansion schema for Cozy Compute Social MMO.
-- Additive & idempotent DDL covering:
--   - Farm mastery (level, XP, reputation), unlocked zones, tools, facilities, almanac
--   - Expanded 60-plot grid (CHECK < 128), zones, fertilizer types, sprinklers, crop quality
--   - Orchard fruit trees & Langstroth beehives (farm_orchard_trees)
--   - Livestock petting, affection XP, zone_id
--   - Artisan processing stations & server-timed job queue (farm_artisan_jobs)
--   - Quality stack counts on farm_warehouse_items (preserving UNIQUE(farm_id, item_id))
--   - Dynamic daily Farm Order Board (farm_orders) & Shipping Bin logs (farm_shipping_logs)
--   - Daily co-op guest Fame cap enforcement (farm_coop_fame_daily)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FARMS TABLE EXPANSION
-- ----------------------------------------------------------------------------
ALTER TABLE farms
  ADD COLUMN IF NOT EXISTS farm_level integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS farm_xp integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS farm_reputation integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unlocked_zones text[] NOT NULL DEFAULT ARRAY['homestead', 'field_starter'],
  ADD COLUMN IF NOT EXISTS tools jsonb NOT NULL DEFAULT '{"watering_can":1,"hoe":1,"scythe":1}'::jsonb,
  ADD COLUMN IF NOT EXISTS facilities jsonb NOT NULL DEFAULT '{"silo":0,"coop":1,"barn":1,"greenhouse":0,"artisan_mill":1,"aerator":0}'::jsonb,
  ADD COLUMN IF NOT EXISTS discovered_items text[] NOT NULL DEFAULT ARRAY[]::text[];

DO $$
BEGIN
  ALTER TABLE farms DROP CONSTRAINT IF EXISTS farms_farm_level_check;
  ALTER TABLE farms ADD CONSTRAINT farms_farm_level_check CHECK (farm_level >= 1 AND farm_level <= 100);
  ALTER TABLE farms DROP CONSTRAINT IF EXISTS farms_farm_xp_check;
  ALTER TABLE farms ADD CONSTRAINT farms_farm_xp_check CHECK (farm_xp >= 0);
  ALTER TABLE farms DROP CONSTRAINT IF EXISTS farms_farm_reputation_check;
  ALTER TABLE farms ADD CONSTRAINT farms_farm_reputation_check CHECK (farm_reputation >= 0);
END $$;

-- ----------------------------------------------------------------------------
-- 2. FARM_PLOTS TABLE EXPANSION (60 plots across 5 zones; future-proofed < 128)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER TABLE farm_plots DROP CONSTRAINT IF EXISTS farm_plots_plot_index_check;
  ALTER TABLE farm_plots ADD CONSTRAINT farm_plots_plot_index_check
    CHECK (plot_index >= 0 AND plot_index < 128);
END $$;

ALTER TABLE farm_plots
  ADD COLUMN IF NOT EXISTS zone_id text NOT NULL DEFAULT 'field_starter',
  ADD COLUMN IF NOT EXISTS fertilizer_type text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS sprinkler_tier smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS watered_bonus_sec integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS crop_quality text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS last_watered_by uuid DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
  ALTER TABLE farm_plots DROP CONSTRAINT IF EXISTS farm_plots_fertilizer_type_check;
  ALTER TABLE farm_plots ADD CONSTRAINT farm_plots_fertilizer_type_check
    CHECK (fertilizer_type IS NULL OR fertilizer_type IN ('bio', 'worm', 'golden'));

  ALTER TABLE farm_plots DROP CONSTRAINT IF EXISTS farm_plots_sprinkler_tier_check;
  ALTER TABLE farm_plots ADD CONSTRAINT farm_plots_sprinkler_tier_check
    CHECK (sprinkler_tier BETWEEN 0 AND 3);

  ALTER TABLE farm_plots DROP CONSTRAINT IF EXISTS farm_plots_crop_quality_check;
  ALTER TABLE farm_plots ADD CONSTRAINT farm_plots_crop_quality_check
    CHECK (crop_quality IS NULL OR crop_quality IN ('normal', 'silver', 'gold', 'prismatic'));
END $$;

-- Backfill fertilizer_type and zone_id for existing plots
UPDATE farm_plots
   SET fertilizer_type = 'bio'
 WHERE is_fertilized = true
   AND fertilizer_type IS NULL;

UPDATE farm_plots
   SET zone_id = CASE
     WHEN plot_index < 12 THEN 'field_starter'
     WHEN plot_index < 24 THEN 'field_meadow'
     WHEN plot_index < 36 THEN 'field_river'
     WHEN plot_index < 48 THEN 'field_terrace'
     ELSE 'greenhouse'
   END;

CREATE INDEX IF NOT EXISTS farm_plots_farm_zone_idx ON farm_plots (farm_id, zone_id);

-- Update reusable provisioning helper to cover 60 plots (0..59)
CREATE OR REPLACE FUNCTION provision_farm_plots(target_farm_id uuid)
RETURNS void AS $$
BEGIN
  INSERT INTO farm_plots (
    farm_id,
    plot_index,
    zone_id,
    is_unlocked,
    unlock_price,
    growth_stage,
    is_tilled
  )
  SELECT
    target_farm_id,
    s.idx,
    CASE
      WHEN s.idx < 12 THEN 'field_starter'
      WHEN s.idx < 24 THEN 'field_meadow'
      WHEN s.idx < 36 THEN 'field_river'
      WHEN s.idx < 48 THEN 'field_terrace'
      ELSE 'greenhouse'
    END,
    CASE WHEN s.idx < 4 THEN true ELSE false END,
    CASE
      WHEN s.idx < 4 THEN 0
      WHEN s.idx < 8 THEN 250
      WHEN s.idx < 12 THEN 500
      WHEN s.idx < 16 THEN 1000
      WHEN s.idx < 20 THEN 1500
      WHEN s.idx < 24 THEN 2500
      WHEN s.idx < 28 THEN 3500
      WHEN s.idx < 32 THEN 5000
      WHEN s.idx < 36 THEN 7500
      WHEN s.idx < 40 THEN 4000
      WHEN s.idx < 44 THEN 6000
      WHEN s.idx < 48 THEN 8500
      WHEN s.idx < 52 THEN 0
      WHEN s.idx < 56 THEN 4000
      ELSE 6500
    END,
    'empty',
    false
  FROM generate_series(0, 59) AS s(idx)
  ON CONFLICT (farm_id, plot_index) DO NOTHING;
END;
$$ LANGUAGE plpgsql;

-- Backfill new plots (36..59) for existing farms
INSERT INTO farm_plots (
  farm_id,
  plot_index,
  zone_id,
  is_unlocked,
  unlock_price,
  growth_stage,
  is_tilled
)
SELECT
  f.id,
  s.idx,
  CASE
    WHEN s.idx < 12 THEN 'field_starter'
    WHEN s.idx < 24 THEN 'field_meadow'
    WHEN s.idx < 36 THEN 'field_river'
    WHEN s.idx < 48 THEN 'field_terrace'
    ELSE 'greenhouse'
  END,
  CASE WHEN s.idx < 4 THEN true ELSE false END,
  CASE
    WHEN s.idx < 4 THEN 0
    WHEN s.idx < 8 THEN 250
    WHEN s.idx < 12 THEN 500
    WHEN s.idx < 16 THEN 1000
    WHEN s.idx < 20 THEN 1500
    WHEN s.idx < 24 THEN 2500
    WHEN s.idx < 28 THEN 3500
    WHEN s.idx < 32 THEN 5000
    WHEN s.idx < 36 THEN 7500
    WHEN s.idx < 40 THEN 4000
    WHEN s.idx < 44 THEN 6000
    WHEN s.idx < 48 THEN 8500
    WHEN s.idx < 52 THEN 0
    WHEN s.idx < 56 THEN 4000
    ELSE 6500
  END,
  'empty',
  false
FROM farms f
CROSS JOIN generate_series(0, 59) AS s(idx)
ON CONFLICT (farm_id, plot_index) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. FARM_ORCHARD_TREES TABLE (Perennial Fruit Trees & Langstroth Beehives)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_orchard_trees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('orchard_tree', 'beehive')),
  slot_index smallint NOT NULL CHECK (slot_index >= 0 AND slot_index < 16),
  species_id text NOT NULL,
  planted_at timestamptz NOT NULL DEFAULT now(),
  last_harvest_at timestamptz DEFAULT NULL,
  watered_at timestamptz DEFAULT NULL,
  tier smallint NOT NULL DEFAULT 1 CHECK (tier >= 1 AND tier <= 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (farm_id, kind, slot_index)
);

CREATE INDEX IF NOT EXISTS farm_orchard_farm_kind_idx
  ON farm_orchard_trees (farm_id, kind);

-- ----------------------------------------------------------------------------
-- 4. FARM_ANIMALS TABLE EXPANSION (Petting, Affection XP, Zone)
-- ----------------------------------------------------------------------------
ALTER TABLE farm_animals
  ADD COLUMN IF NOT EXISTS petted_at timestamptz DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS zone_id text NOT NULL DEFAULT 'barn_poultry',
  ADD COLUMN IF NOT EXISTS affection_xp integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  ALTER TABLE farm_animals DROP CONSTRAINT IF EXISTS farm_animals_affection_xp_check;
  ALTER TABLE farm_animals ADD CONSTRAINT farm_animals_affection_xp_check CHECK (affection_xp >= 0);
END $$;

UPDATE farm_animals
   SET zone_id = CASE
     WHEN animal_type IN ('chicken', 'duck', 'poultry') THEN 'barn_poultry'
     WHEN animal_type = 'cow' THEN 'barn_cattle'
     WHEN animal_type = 'pig' THEN 'barn_pig'
     ELSE 'barn_goat'
   END;

CREATE INDEX IF NOT EXISTS farm_animals_petted_idx ON farm_animals (farm_id, petted_at);

-- ----------------------------------------------------------------------------
-- 5. FARM_ARTISAN_JOBS TABLE (Server-Timed Artisan Workshop Queue)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_artisan_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  station_id text NOT NULL,
  slot_index smallint NOT NULL DEFAULT 0 CHECK (slot_index >= 0 AND slot_index < 32),
  recipe_id text NOT NULL,
  input_quality text NOT NULL DEFAULT 'normal' CHECK (input_quality IN ('normal', 'silver', 'gold', 'prismatic')),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0 AND quantity <= 50),
  started_at timestamptz NOT NULL DEFAULT now(),
  ready_at timestamptz NOT NULL,
  output_item_id text NOT NULL,
  output_quantity integer NOT NULL DEFAULT 1 CHECK (output_quantity > 0),
  output_quality text NOT NULL DEFAULT 'normal' CHECK (output_quality IN ('normal', 'silver', 'gold', 'prismatic')),
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'collected', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS farm_artisan_active_slot_uq
  ON farm_artisan_jobs (farm_id, station_id, slot_index)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS farm_artisan_farm_status_idx
  ON farm_artisan_jobs (farm_id, status, ready_at);

-- ----------------------------------------------------------------------------
-- 6. FARM_WAREHOUSE_ITEMS EXPANSION (Artisan/Orchard categories & quality stacks)
-- Preserves UNIQUE (farm_id, item_id) so existing SQL & Resident Kitchen work seamlessly.
-- Normal quality count is derived as: quantity - qty_silver - qty_gold - qty_prismatic.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER TABLE farm_warehouse_items DROP CONSTRAINT IF EXISTS farm_warehouse_items_category_check;
  ALTER TABLE farm_warehouse_items ADD CONSTRAINT farm_warehouse_items_category_check
    CHECK (category IN ('crop', 'animal_product', 'seed', 'supply', 'artisan', 'orchard'));
END $$;

ALTER TABLE farm_warehouse_items
  ADD COLUMN IF NOT EXISTS qty_silver integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qty_gold integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS qty_prismatic integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  ALTER TABLE farm_warehouse_items DROP CONSTRAINT IF EXISTS farm_warehouse_quality_bounds_check;
  ALTER TABLE farm_warehouse_items ADD CONSTRAINT farm_warehouse_quality_bounds_check
    CHECK (
      qty_silver >= 0
      AND qty_gold >= 0
      AND qty_prismatic >= 0
      AND (qty_silver + qty_gold + qty_prismatic) <= quantity
    );
END $$;

-- ----------------------------------------------------------------------------
-- 7. FARM_ORDERS TABLE (Dynamic Daily Tiered Farm Order Board)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  day_key date NOT NULL,
  slot smallint NOT NULL CHECK (slot >= 0 AND slot < 12),
  template_id text NOT NULL,
  tier smallint NOT NULL CHECK (tier IN (1, 2, 3)),
  title text NOT NULL,
  client_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  requirements jsonb NOT NULL,
  reward_coin integer NOT NULL CHECK (reward_coin >= 0),
  reward_fame integer NOT NULL DEFAULT 0 CHECK (reward_fame >= 0),
  reward_xp integer NOT NULL DEFAULT 0 CHECK (reward_xp >= 0),
  reward_reputation integer NOT NULL DEFAULT 0 CHECK (reward_reputation >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  completed_at timestamptz DEFAULT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (farm_id, day_key, slot)
);

CREATE INDEX IF NOT EXISTS farm_orders_farm_day_idx
  ON farm_orders (farm_id, day_key, status);

-- ----------------------------------------------------------------------------
-- 8. FARM_SHIPPING_LOGS TABLE (Shipping Bin Batch Sell Audit)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_shipping_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  day_key date NOT NULL,
  items jsonb NOT NULL,
  total_items integer NOT NULL CHECK (total_items > 0),
  total_coin integer NOT NULL CHECK (total_coin >= 0),
  mastery_bonus_pct integer NOT NULL DEFAULT 0,
  xp_earned integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS farm_shipping_farm_day_idx
  ON farm_shipping_logs (farm_id, day_key);

-- ----------------------------------------------------------------------------
-- 9. FARM_COOP_FAME_DAILY TABLE (Server-Enforced 150 Fame / UTC+7 Day Cap)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_coop_fame_daily (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_key date NOT NULL,
  fame_earned integer NOT NULL DEFAULT 0 CHECK (fame_earned >= 0 AND fame_earned <= 150),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day_key)
);
