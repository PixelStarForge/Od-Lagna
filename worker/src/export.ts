import { timingSafeEqualStr } from "./auth";
import { handleMediaExportRoutes } from "./media";

interface QnaRow {
  id: string;
  question: string;
  answer: string;
  characters_json: string;
  topics_json: string;
  arc: string;
  sources_json: string;
  verified: number;
  date_str: string | null;
  importance: number | null;
}

interface TriviaRow {
  id: string;
  title: string | null;
  text: string;
  characters_json: string;
  topics_json: string;
  arc: string;
  sources_json: string;
  verified: number;
  date_str: string | null;
  importance: number | null;
}

const MAX_QNA_PER_SHARD = 1000;

export async function verifyExportSecret(
  request: Request,
  expectedSecret: string
): Promise<boolean> {
  if (!expectedSecret) return false;
  const auth = request.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  if (!provided) return false;
  return timingSafeEqualStr(provided, expectedSecret);
}

export async function handleExportRoutes(
  pathname: string,
  method: string,
  request: Request,
  env: Env
): Promise<Response | null> {
  if (!pathname.startsWith("/api/export/")) return null;

  const authorized = await verifyExportSecret(request, env.EXPORT_SECRET);
  if (!authorized) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (pathname === "/api/export/dirty" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT shard_key, version, hash, dirty, updated_at FROM shard_versions WHERE dirty = 1"
    ).all();
    return Response.json({ dirty: rows.results });
  }

  if (pathname === "/api/export/mark-clean" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as {
      shards?: Array<{ key: string; hash: string }>;
    };
    const items = Array.isArray(body.shards) ? body.shards : [];
    for (const item of items) {
      await env.DB.prepare(
        `INSERT INTO shard_versions (shard_key, version, hash, dirty, updated_at)
         VALUES (?, 1, ?, 0, datetime('now'))
         ON CONFLICT(shard_key) DO UPDATE SET
           version = version + 1,
           hash = excluded.hash,
           dirty = 0,
           updated_at = datetime('now')`
      )
        .bind(item.key, item.hash)
        .run();
    }
    return Response.json({ ok: true, updated: items.length });
  }

  if (pathname.startsWith("/api/export/shard/") && method === "GET") {
    const key = decodeURIComponent(pathname.replace("/api/export/shard/", ""));
    const payload = await buildShardFromD1(env.DB, key);
    if (payload === null) {
      return Response.json({ error: `Unknown shard key: ${key}` }, { status: 404 });
    }
    return Response.json(payload);
  }

  const mediaExportRes = await handleMediaExportRoutes(pathname, method, request, env);
  if (mediaExportRes) return mediaExportRes;

  return Response.json({ error: "Not found" }, { status: 404 });
}

export async function buildShardFromD1(
  db: D1Database,
  key: string
): Promise<unknown | null> {
  if (key === "config") {
    const rows = await db
      .prepare("SELECT key, value_json FROM config_kv")
      .all<{ key: string; value_json: string }>();
    const out: Record<string, unknown> = {};
    for (const r of rows.results) {
      out[r.key === "reading_guide" ? "readingGuide" : r.key] = JSON.parse(r.value_json);
    }
    return out;
  }

  if (key === "trivia") {
    const rows = await db
      .prepare("SELECT * FROM trivia_entries WHERE deleted_at IS NULL ORDER BY id ASC")
      .all<TriviaRow>();
    return rows.results.map((r) => ({
      id: r.id,
      ...(r.title ? { title: r.title } : {}),
      text: r.text,
      characters: JSON.parse(r.characters_json),
      topics: JSON.parse(r.topics_json),
      arc: r.arc,
      sources: JSON.parse(r.sources_json),
      verified: Boolean(r.verified),
      ...(r.date_str ? { dateTime: r.date_str } : {}),
      ...(r.importance !== null ? { importance: r.importance } : {}),
    }));
  }

  if (key === "characters") {
    const rows = await db
      .prepare("SELECT data_json FROM characters WHERE deleted_at IS NULL ORDER BY id ASC")
      .all<{ data_json: string }>();
    return rows.results.map((r) => JSON.parse(r.data_json));
  }

  if (key === "twitter-short-stories") {
    const rows = await db
      .prepare("SELECT data_json FROM twitter_short_stories WHERE deleted_at IS NULL ORDER BY id ASC")
      .all<{ data_json: string }>();
    return rows.results.map((r) => JSON.parse(r.data_json));
  }

  if (key === "supplements") {
    const rows = await db
      .prepare("SELECT story_slug, data_json FROM supplements WHERE deleted_at IS NULL ORDER BY story_slug, id")
      .all<{ story_slug: string; data_json: string }>();
    const grouped: Record<string, unknown[]> = {};
    for (const r of rows.results) {
      grouped[r.story_slug] = grouped[r.story_slug] ?? [];
      grouped[r.story_slug].push(JSON.parse(r.data_json));
    }
    return grouped;
  }

  if (key === "anime-catalog") {
    const rows = await db
      .prepare("SELECT data_json FROM anime_seasons WHERE deleted_at IS NULL ORDER BY sort_order ASC")
      .all<{ data_json: string }>();
    return rows.results.map((r) => JSON.parse(r.data_json));
  }

  if (key.startsWith("anime-")) {
    const seasonId = key.slice("anime-".length);
    const rows = await db
      .prepare(
        "SELECT data_json FROM anime_episodes WHERE season_id = ? AND deleted_at IS NULL ORDER BY episode_number ASC"
      )
      .bind(seasonId)
      .all<{ data_json: string }>();
    return rows.results.map((r) => JSON.parse(r.data_json));
  }

  if (key === "timeline") {
    const [eras, events, ifRoutes] = await Promise.all([
      db.prepare("SELECT data_json FROM timeline_eras WHERE deleted_at IS NULL ORDER BY sort_order ASC").all<{ data_json: string }>(),
      db.prepare("SELECT data_json FROM timeline_events WHERE deleted_at IS NULL ORDER BY era_id, sort_order ASC").all<{ data_json: string }>(),
      db.prepare("SELECT data_json FROM timeline_if_routes WHERE deleted_at IS NULL ORDER BY slug ASC").all<{ data_json: string }>(),
    ]);
    return {
      eras: eras.results.map((r) => JSON.parse(r.data_json)),
      events: events.results.map((r) => JSON.parse(r.data_json)),
      ifRoutes: ifRoutes.results.map((r) => JSON.parse(r.data_json)),
    };
  }

  if (key === "constellations") {
    const rows = await db
      .prepare("SELECT key, data_json FROM constellation_data")
      .all<{ key: string; data_json: string }>();
    const out: Record<string, unknown> = { stars: [], constellations: [], characterStars: [] };
    for (const r of rows.results) {
      if (r.key === "character-stars") out.characterStars = JSON.parse(r.data_json);
      else out[r.key] = JSON.parse(r.data_json);
    }
    return out;
  }

  if (key === "power-system") {
    const [categories, entries] = await Promise.all([
      db
        .prepare("SELECT data_json FROM power_system_categories ORDER BY sort_order ASC, slug ASC")
        .all<{ data_json: string }>(),
      db
        .prepare("SELECT data_json FROM power_system_entries WHERE deleted_at IS NULL ORDER BY category ASC, name ASC")
        .all<{ data_json: string }>(),
    ]);
    return {
      categories: categories.results.map((r) => JSON.parse(r.data_json)),
      entries: entries.results.map((r) => JSON.parse(r.data_json)),
    };
  }

  if (key.startsWith("qna-")) {
    const suffix = key.slice("qna-".length);
    const explicitPart = suffix.match(/^(.*)-part-(\d+)$/);
    // Legacy `-<n>` split only for non-numbered arcs (e.g. `qna-general-1`), never `qna-arc-5`.
    const legacyPart = !explicitPart && !suffix.startsWith("arc-") ? suffix.match(/^(.*)-(\d+)$/) : null;
    const partMatch = explicitPart || legacyPart;
    const arcSlug = partMatch ? partMatch[1] : suffix;
    const hasExplicitPart = Boolean(partMatch);
    const part = partMatch ? Math.max(1, parseInt(partMatch[2], 10)) : 1;
    const offset = (part - 1) * MAX_QNA_PER_SHARD;

    const rows = hasExplicitPart
      ? await db
          .prepare(
            "SELECT * FROM qna_entries WHERE arc = ? AND deleted_at IS NULL ORDER BY id ASC LIMIT ? OFFSET ?"
          )
          .bind(arcSlug, MAX_QNA_PER_SHARD, offset)
          .all<QnaRow>()
      : await db
          .prepare(
            "SELECT * FROM qna_entries WHERE arc = ? AND deleted_at IS NULL ORDER BY id ASC"
          )
          .bind(arcSlug)
          .all<QnaRow>();

    return rows.results.map((r) => ({
      id: r.id,
      question: r.question,
      answer: r.answer,
      characters: JSON.parse(r.characters_json),
      topics: JSON.parse(r.topics_json),
      arc: r.arc,
      sources: JSON.parse(r.sources_json),
      verified: Boolean(r.verified),
      ...(r.date_str ? { dateTime: r.date_str } : {}),
      ...(r.importance !== null ? { importance: r.importance } : {}),
    }));
  }

  return null;
}
