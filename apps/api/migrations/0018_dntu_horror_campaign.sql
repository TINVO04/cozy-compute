-- "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU" (3D Psychological Horror Campaign)
-- Server-authoritative 3-slot multi-session save/load + ending completion ledger.

CREATE TABLE IF NOT EXISTS dntu_horror_saves (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
  difficulty text NOT NULL DEFAULT 'standard' CHECK (difficulty IN ('standard', 'nightmare')),
  act smallint NOT NULL DEFAULT 1 CHECK (act BETWEEN 1 AND 7),
  quest_id text NOT NULL,
  floor_id text NOT NULL,
  room_id text NOT NULL,
  play_time_sec integer NOT NULL DEFAULT 0 CHECK (play_time_sec >= 0),
  caught_count integer NOT NULL DEFAULT 0 CHECK (caught_count >= 0),
  evidence_count smallint NOT NULL DEFAULT 0 CHECK (evidence_count BETWEEN 0 AND 6),
  visited_room_count smallint NOT NULL DEFAULT 1 CHECK (visited_room_count BETWEEN 0 AND 33),
  state_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, slot)
);

CREATE INDEX IF NOT EXISTS dntu_horror_saves_user_updated_idx
  ON dntu_horror_saves (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS dntu_horror_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
  ending_id text NOT NULL CHECK (ending_id IN ('burn_ledger', 'late_bell', 'proctor_13')),
  difficulty text NOT NULL DEFAULT 'standard' CHECK (difficulty IN ('standard', 'nightmare')),
  play_time_sec integer NOT NULL DEFAULT 0 CHECK (play_time_sec >= 0),
  caught_count integer NOT NULL DEFAULT 0 CHECK (caught_count >= 0),
  evidence_count smallint NOT NULL DEFAULT 0 CHECK (evidence_count BETWEEN 0 AND 6),
  visited_room_count smallint NOT NULL DEFAULT 1 CHECK (visited_room_count BETWEEN 0 AND 33),
  coin_awarded integer NOT NULL DEFAULT 0 CHECK (coin_awarded >= 0),
  fame_awarded integer NOT NULL DEFAULT 0 CHECK (fame_awarded >= 0),
  first_time_ending boolean NOT NULL DEFAULT false,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dntu_horror_completions_user_idx
  ON dntu_horror_completions (user_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS dntu_horror_completions_ending_idx
  ON dntu_horror_completions (user_id, ending_id);
