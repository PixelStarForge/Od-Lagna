-- Od-Lagna Cloudflare D1 Initial Schema (SQLite)
-- Zero-cost architecture: content store + FTS5 search + 9 admin accounts + audit log + future voting

-- 1. Admin Auth & Security
CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY, -- "ip:<addr>" or "user:<username>"
  fail_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Audit Log & Shard State
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'restore')),
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS shard_versions (
  shard_key TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  hash TEXT NOT NULL DEFAULT '',
  dirty INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Static Config Registries (arcs, characters list, topics, contributors, reading_guide)
CREATE TABLE IF NOT EXISTS config_kv (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

-- 4. Q&A and Trivia
CREATE TABLE IF NOT EXISTS qna_entries (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  characters_json TEXT NOT NULL DEFAULT '[]',
  topics_json TEXT NOT NULL DEFAULT '[]',
  arc TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  verified INTEGER NOT NULL DEFAULT 0,
  date_str TEXT,
  importance INTEGER CHECK (importance IS NULL OR (importance BETWEEN 1 AND 10)),
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_qna_arc ON qna_entries(arc) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_qna_updated ON qna_entries(updated_at DESC);

CREATE TABLE IF NOT EXISTS trivia_entries (
  id TEXT PRIMARY KEY,
  title TEXT,
  text TEXT NOT NULL,
  characters_json TEXT NOT NULL DEFAULT '[]',
  topics_json TEXT NOT NULL DEFAULT '[]',
  arc TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  verified INTEGER NOT NULL DEFAULT 0,
  date_str TEXT,
  importance INTEGER CHECK (importance IS NULL OR (importance BETWEEN 1 AND 10)),
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_trivia_arc ON trivia_entries(arc) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trivia_updated ON trivia_entries(updated_at DESC);

-- Server-side FTS5 search across Q&As + Trivia (avoids huge client search index at 20x scale)
CREATE VIRTUAL TABLE IF NOT EXISTS archive_fts USING fts5(
  entry_type UNINDEXED,
  id UNINDEXED,
  arc UNINDEXED,
  title,
  body,
  characters,
  topics
);

-- 5. Characters, Stories, Supplements, Twitter Short Stories
CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  arc TEXT NOT NULL,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS stories (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  story_type TEXT NOT NULL DEFAULT 'if',
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS supplements (
  id TEXT NOT NULL,
  story_slug TEXT NOT NULL,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT,
  PRIMARY KEY (story_slug, id)
);

CREATE TABLE IF NOT EXISTS twitter_short_stories (
  id TEXT PRIMARY KEY,
  arc TEXT NOT NULL DEFAULT 'general',
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

-- 6. Anime Catalog & Episodes
CREATE TABLE IF NOT EXISTS anime_seasons (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 99,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS anime_episodes (
  id TEXT PRIMARY KEY,
  season_id TEXT NOT NULL,
  episode_number INTEGER NOT NULL,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_anime_ep_season ON anime_episodes(season_id, episode_number) WHERE deleted_at IS NULL;

-- 7. Timeline & Constellations
CREATE TABLE IF NOT EXISTS timeline_eras (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  era_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  arc TEXT,
  importance INTEGER CHECK (importance IS NULL OR (importance BETWEEN 1 AND 10)),
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_timeline_era ON timeline_events(era_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS timeline_if_routes (
  slug TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS constellation_data (
  key TEXT PRIMARY KEY, -- 'stars' | 'constellations' | 'character-stars'
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

-- 8. Phase 2 Ready: Public Voter Accounts & Uncapped-Heart Voting
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'email')),
  provider_sub TEXT,
  email TEXT UNIQUE,
  password_hash TEXT,
  salt TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS votes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('ship', 'theory')),
  target_id TEXT NOT NULL,
  reaction TEXT NOT NULL CHECK (reaction IN ('up', 'down', 'heart')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, target_type, target_id, reaction)
);

CREATE TABLE IF NOT EXISTS vote_totals (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 0,
  downvotes INTEGER NOT NULL DEFAULT 0,
  hearts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (target_type, target_id)
);
