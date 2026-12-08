import { ArcConfig, IfRouteConfig } from "../../lib/schema";

export interface AuditInput {
  adminId: string;
  targetType: string;
  targetId: string;
  action: "create" | "update" | "delete" | "restore";
  beforeObj: unknown | null;
  afterObj: unknown | null;
}

export async function recordAuditLog(db: D1Database, entry: AuditInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_log (admin_id, target_type, target_id, action, before_json, after_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      entry.adminId,
      entry.targetType,
      entry.targetId,
      entry.action,
      entry.beforeObj === null ? null : JSON.stringify(entry.beforeObj),
      entry.afterObj === null ? null : JSON.stringify(entry.afterObj)
    )
    .run();
}

export async function markShardDirty(db: D1Database, shardKey: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO shard_versions (shard_key, version, dirty, updated_at)
       VALUES (?, 1, 1, datetime('now'))
       ON CONFLICT(shard_key) DO UPDATE SET
         dirty = 1,
         updated_at = datetime('now')`
    )
    .bind(shardKey)
    .run();
}

export async function upsertArchiveFts(
  db: D1Database,
  params: {
    entryType: "qna" | "trivia";
    id: string;
    arc: string;
    title: string;
    body: string;
    characters: string[];
    topics: string[];
  }
): Promise<void> {
  await db
    .prepare("DELETE FROM archive_fts WHERE entry_type = ? AND id = ?")
    .bind(params.entryType, params.id)
    .run();

  await db
    .prepare(
      `INSERT INTO archive_fts (entry_type, id, arc, title, body, characters, topics)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.entryType,
      params.id,
      params.arc,
      params.title,
      params.body,
      params.characters.join(" "),
      params.topics.join(" ")
    )
    .run();
}

export async function deleteArchiveFts(
  db: D1Database,
  entryType: "qna" | "trivia",
  id: string
): Promise<void> {
  await db
    .prepare("DELETE FROM archive_fts WHERE entry_type = ? AND id = ?")
    .bind(entryType, id)
    .run();
}

export async function getAdminConfigs(db: D1Database): Promise<{
  arcs: ArcConfig[];
  ifRoutes: IfRouteConfig[];
  characters: string[];
  topics: string[];
}> {
  const rows = await db
    .prepare(
      "SELECT key, value_json FROM config_kv WHERE key IN ('arcs', 'stories', 'characters', 'topics')"
    )
    .all<{ key: string; value_json: string }>();

  const map = new Map<string, unknown>();
  for (const row of rows.results) {
    try {
      map.set(row.key, JSON.parse(row.value_json));
    } catch {
      // ignore malformed config row
    }
  }

  return {
    arcs: (map.get("arcs") as ArcConfig[]) ?? [],
    ifRoutes: (map.get("stories") as IfRouteConfig[]) ?? [],
    characters: (map.get("characters") as string[]) ?? [],
    topics: (map.get("topics") as string[]) ?? [],
  };
}

export async function mergeTagRegistries(
  db: D1Database,
  newChars: string[],
  newTopics: string[],
  adminId: string
): Promise<void> {
  const cleanChars = newChars.map((s) => s.trim()).filter((s) => s.length >= 2);
  const cleanTopics = newTopics.map((s) => s.trim()).filter((s) => s.length >= 2);
  if (cleanChars.length === 0 && cleanTopics.length === 0) return;

  const configs = await getAdminConfigs(db);

  if (cleanChars.length > 0) {
    const merged = Array.from(new Set([...configs.characters, ...cleanChars])).sort();
    if (merged.length !== configs.characters.length) {
      await db
        .prepare(
          `INSERT OR REPLACE INTO config_kv (key, value_json, updated_at, updated_by)
           VALUES ('characters', ?, datetime('now'), ?)`
        )
        .bind(JSON.stringify(merged), adminId)
        .run();
      await markShardDirty(db, "config");
    }
  }

  if (cleanTopics.length > 0) {
    const merged = Array.from(new Set([...configs.topics, ...cleanTopics])).sort();
    if (merged.length !== configs.topics.length) {
      await db
        .prepare(
          `INSERT OR REPLACE INTO config_kv (key, value_json, updated_at, updated_by)
           VALUES ('topics', ?, datetime('now'), ?)`
        )
        .bind(JSON.stringify(merged), adminId)
        .run();
      await markShardDirty(db, "config");
    }
  }
}

export async function nextQnaId(db: D1Database): Promise<string> {
  const row = await db
    .prepare(
      "SELECT MAX(CAST(id AS INTEGER)) AS max_id FROM qna_entries WHERE id GLOB '[0-9]*'"
    )
    .first<{ max_id: number | null }>();
  const next = (row?.max_id ?? 0) + 1;
  return String(next).padStart(4, "0");
}

export async function nextTriviaId(db: D1Database): Promise<string> {
  const row = await db
    .prepare(
      "SELECT MAX(CAST(SUBSTR(id, 4) AS INTEGER)) AS max_id FROM trivia_entries WHERE id LIKE 'TR-%'"
    )
    .first<{ max_id: number | null }>();
  const next = (row?.max_id ?? 0) + 1;
  return `TR-${String(next).padStart(4, "0")}`;
}

export function sanitizeFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .slice(0, 8);
  return tokens.map((t) => `"${t}"*`).join(" ");
}
