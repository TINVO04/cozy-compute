-- VietProDev "Ca Đêm" Co-op (1-4 Players): add squad size, lobby code, and co-op bonus tracking to horror_runs.

ALTER TABLE horror_runs
  ADD COLUMN IF NOT EXISTS party_size SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS lobby_code TEXT,
  ADD COLUMN IF NOT EXISTS coop_bonus_coin INT NOT NULL DEFAULT 0;
