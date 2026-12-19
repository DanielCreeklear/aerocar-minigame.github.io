CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'time_trial',
  rules_version TEXT NOT NULL,
  week_key TEXT NOT NULL,
  player_name TEXT NOT NULL,
  team_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  lap_ms INTEGER NOT NULL,
  s1_ms INTEGER,
  s2_ms INTEGER,
  s3_ms INTEGER,
  replay_rle TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_all
  ON runs (track_id, mode, rules_version, lap_ms ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_runs_weekly
  ON runs (track_id, mode, rules_version, week_key, lap_ms ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS used_tokens (
  run_id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_used_tokens_exp
  ON used_tokens (expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
