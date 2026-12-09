-- VietProDev "Ca Đêm" (3D Horror Mode) migration
-- Disables legacy 2D company_bugfix without deleting historical activity_runs records,
-- adds vietprodev_horror run tracking & server-authoritative speedrun leaderboard.

UPDATE activities SET enabled = false WHERE slug = 'company_bugfix';

CREATE TABLE IF NOT EXISTS horror_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed integer NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned', 'flagged')),
  started_at timestamptz NOT NULL DEFAULT now(),
  started_day date NOT NULL,
  completed_at timestamptz,
  clear_ms integer CHECK (clear_ms IS NULL OR clear_ms >= 0),
  caught_count integer NOT NULL DEFAULT 0 CHECK (caught_count >= 0),
  coin_awarded integer NOT NULL DEFAULT 0 CHECK (coin_awarded >= 0),
  fame_awarded integer NOT NULL DEFAULT 0 CHECK (fame_awarded >= 0),
  first_clear boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS horror_runs_user_idx
  ON horror_runs (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS horror_runs_user_day_idx
  ON horror_runs (user_id, started_day, status);

CREATE INDEX IF NOT EXISTS horror_runs_lb_all_idx
  ON horror_runs (clear_ms ASC, completed_at ASC)
  WHERE status = 'completed' AND clear_ms IS NOT NULL;

CREATE INDEX IF NOT EXISTS horror_runs_lb_week_idx
  ON horror_runs (completed_at DESC, clear_ms ASC)
  WHERE status = 'completed' AND clear_ms IS NOT NULL;
