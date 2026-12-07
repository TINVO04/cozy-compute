-- ============================================================================
-- Migration: 0013_farm_v3_valley_automation.sql
-- Description: Farm 3.0 ("Thung Lũng Hoa & Cảng Chợ Nổi", Drivable Tractor,
--              Hireable Helpers & AI Scarecrow, Floating Market Merchant Boats)
-- Additive & idempotent DDL preserving 100% of Farm 1.0/2.0 data.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXPAND PROVISIONING HELPER & BACKFILL 16 VALLEY PLOTS (60..75)
-- farm_plots.plot_index CHECK (< 128) was already future-proofed in 0010.
-- ----------------------------------------------------------------------------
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
      WHEN s.idx < 60 THEN 'greenhouse'
      WHEN s.idx < 68 THEN 'valley_flower_terrace'
      ELSE 'valley_highland_terrace'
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
      WHEN s.idx < 60 THEN 6500
      WHEN s.idx < 62 THEN 0
      WHEN s.idx < 64 THEN 3000
      WHEN s.idx < 68 THEN 4500
      WHEN s.idx < 70 THEN 0
      WHEN s.idx < 72 THEN 5000
      ELSE 7500
    END,
    'empty',
    false
  FROM generate_series(0, 75) AS s(idx)
  ON CONFLICT (farm_id, plot_index) DO NOTHING;
END;
$$ LANGUAGE plpgsql;

-- Backfill valley plots (60..75) for all existing farms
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
    WHEN s.idx < 68 THEN 'valley_flower_terrace'
    ELSE 'valley_highland_terrace'
  END,
  false,
  CASE
    WHEN s.idx < 62 THEN 0
    WHEN s.idx < 64 THEN 3000
    WHEN s.idx < 68 THEN 4500
    WHEN s.idx < 70 THEN 0
    WHEN s.idx < 72 THEN 5000
    ELSE 7500
  END,
  'empty',
  false
FROM farms f
CROSS JOIN generate_series(60, 75) AS s(idx)
ON CONFLICT (farm_id, plot_index) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. FARM_TRACTOR TABLE (1:1 per farm, Lv0 locked -> Lv1..3 drivable)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_tractor (
  farm_id uuid PRIMARY KEY REFERENCES farms(id) ON DELETE CASCADE,
  tier smallint NOT NULL DEFAULT 0 CHECK (tier BETWEEN 0 AND 3),
  fuel integer NOT NULL DEFAULT 0 CHECK (fuel >= 0 AND fuel <= 500),
  max_fuel integer NOT NULL DEFAULT 100 CHECK (max_fuel BETWEEN 100 AND 500),
  last_sweep_at timestamptz DEFAULT NULL,
  total_sweeps integer NOT NULL DEFAULT 0 CHECK (total_sweeps >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fuel <= max_fuel)
);

-- Backfill default locked tractor record for existing farms
INSERT INTO farm_tractor (farm_id, tier, fuel, max_fuel)
SELECT id, 0, 0, 100
FROM farms
ON CONFLICT (farm_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. FARM_HELPERS TABLE (4 Hireable Specialists + Smart AI Scarecrow)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_helpers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  helper_id text NOT NULL CHECK (
    helper_id IN ('helper_waterer', 'helper_harvester', 'helper_rancher', 'helper_botanist', 'ai_scarecrow')
  ),
  tier smallint NOT NULL DEFAULT 1 CHECK (tier BETWEEN 1 AND 3),
  assigned_scope text NOT NULL DEFAULT 'all' CHECK (assigned_scope IN ('all', 'farm', 'valley')),
  replant_seed_id text DEFAULT NULL,
  is_active boolean NOT NULL DEFAULT true,
  energy integer NOT NULL DEFAULT 100 CHECK (energy >= 0 AND energy <= 200),
  max_energy integer NOT NULL DEFAULT 100 CHECK (max_energy BETWEEN 50 AND 200),
  hired_at timestamptz NOT NULL DEFAULT now(),
  contract_expires_at timestamptz NOT NULL,
  last_run_at timestamptz NOT NULL DEFAULT now(),
  tasks_completed integer NOT NULL DEFAULT 0 CHECK (tasks_completed >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (farm_id, helper_id),
  CHECK (energy <= max_energy)
);

CREATE INDEX IF NOT EXISTS farm_helpers_farm_active_idx
  ON farm_helpers (farm_id, is_active, contract_expires_at);

-- ----------------------------------------------------------------------------
-- 4. FARM_HELPER_LOGS TABLE (Bounded automation audit log for UI)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_helper_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  helper_id text NOT NULL,
  action_type text NOT NULL CHECK (
    action_type IN (
      'water_plot',
      'harvest_plot',
      'replant_plot',
      'collect_animal',
      'feed_animal',
      'pet_animal',
      'harvest_orchard',
      'harvest_beehive',
      'silo_full_pause'
    )
  ),
  target_label text NOT NULL DEFAULT '',
  item_id text DEFAULT NULL,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  quality text DEFAULT NULL CHECK (quality IS NULL OR quality IN ('normal', 'silver', 'gold', 'prismatic')),
  xp_earned integer NOT NULL DEFAULT 0 CHECK (xp_earned >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS farm_helper_logs_farm_created_idx
  ON farm_helper_logs (farm_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. FARM_MARKET_TRADES TABLE (Floating Market surge sales, quotas & orders)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS farm_market_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id uuid NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  slot_key text NOT NULL,
  boat_id text NOT NULL CHECK (
    boat_id IN ('boat_huong_hoa', 'boat_nong_san', 'boat_co_khi', 'boat_hoang_gia')
  ),
  trade_type text NOT NULL CHECK (trade_type IN ('sell_surge', 'buy_supply', 'ship_order')),
  item_id text NOT NULL,
  quality text DEFAULT NULL CHECK (quality IS NULL OR quality IN ('normal', 'silver', 'gold', 'prismatic')),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price integer NOT NULL CHECK (unit_price >= 0),
  surge_pct integer NOT NULL DEFAULT 0 CHECK (surge_pct BETWEEN 0 AND 100),
  total_coin integer NOT NULL CHECK (total_coin >= 0),
  fame_earned integer NOT NULL DEFAULT 0 CHECK (fame_earned >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS farm_market_trades_slot_idx
  ON farm_market_trades (farm_id, slot_key, boat_id, trade_type, item_id);

-- Enforce strictly 1 completion per farm per boat shipment order per rotation slot
CREATE UNIQUE INDEX IF NOT EXISTS farm_market_ship_order_uq
  ON farm_market_trades (farm_id, slot_key, boat_id, item_id)
  WHERE trade_type = 'ship_order';
