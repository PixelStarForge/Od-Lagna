-- Od-Lagna Power System Migration
-- Adds editable category overviews (10 pillars) and power system entries.

CREATE TABLE IF NOT EXISTS power_system_categories (
  slug TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 99,
  arc TEXT NOT NULL DEFAULT 'general',
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS power_system_entries (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  arc TEXT NOT NULL DEFAULT 'general',
  verified INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  deleted_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_power_system_cat
  ON power_system_entries(category, name)
  WHERE deleted_at IS NULL;
