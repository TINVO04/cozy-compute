-- Composite performance indexes for Daily Quest Hub aggregation, Event Hub history,
-- and friend-list reverse lookups. All statements are idempotent.

CREATE INDEX IF NOT EXISTS fishing_catches_user_caught_idx
  ON fishing_catches (user_id, caught_at DESC);

CREATE INDEX IF NOT EXISTS gameplay_actions_user_created_idx
  ON gameplay_actions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS guestbook_entries_author_created_idx
  ON guestbook_entries (author_id, created_at DESC);

CREATE INDEX IF NOT EXISTS resident_orders_user_completed_idx
  ON resident_orders (user_id, completed_at DESC)
  WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS bida_matches_host_finished_idx
  ON bida_matches (host_id, finished_at DESC);

CREATE INDEX IF NOT EXISTS bida_matches_guest_finished_idx
  ON bida_matches (guest_id, finished_at DESC);

CREATE INDEX IF NOT EXISTS events_status_ends_idx
  ON events (status, ends_at DESC);

CREATE INDEX IF NOT EXISTS friends_friend_user_idx
  ON friends (friend_id, user_id);

CREATE INDEX IF NOT EXISTS activity_runs_user_completed_idx
  ON activity_runs (user_id, completed_at DESC)
  WHERE status = 'completed';
