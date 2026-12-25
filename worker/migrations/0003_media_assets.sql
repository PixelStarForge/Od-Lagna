-- Od-Lagna Media Assets Staging & Dedup Metadata Migration
-- Stores temporary WebP/GIF uploads while pending sync to od-lagna-media,
-- and retains lightweight dedup + attribution + takedown metadata forever.

CREATE TABLE IF NOT EXISTS media_assets (
  media_id TEXT PRIMARY KEY,              -- 16-char lowercase hex SHA-256 prefix
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'removed', 'purged')), -- 'pending' | 'synced' | 'removed' | 'purged'
  format TEXT NOT NULL DEFAULT 'webp' CHECK (format IN ('webp', 'gif')), -- 'webp' | 'gif' (full variant; thumb is always webp)
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  dominant_color TEXT,                    -- '#rrggbb'
  has_alpha INTEGER NOT NULL DEFAULT 0,
  full_size INTEGER NOT NULL,
  thumb_size INTEGER NOT NULL,
  full_blob BLOB,                         -- populated while pending; NULLed after sync/removal
  thumb_blob BLOB,                        -- populated while pending; NULLed after sync/removal
  credit_name TEXT,                       -- canonical default (nullable = unknown)
  credit_url TEXT,
  source_label TEXT,
  source_url TEXT,                        -- canonical default (nullable = not found)
  source_type TEXT NOT NULL DEFAULT 'other',
  permission_note TEXT,                   -- optional internal artist note / takedown contact
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  synced_at TEXT,
  removed_at TEXT,
  purged_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_media_assets_status
  ON media_assets(status);
