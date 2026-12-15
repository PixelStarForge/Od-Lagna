import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getEntrySources, type QnaSource } from "../lib/schema";

const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "data");
const CONTENT_DIR = path.join(ROOT_DIR, "content");
const CACHE_DIR = path.join(ROOT_DIR, ".cache");
const PENDING_CLEAN_PATH = path.join(CACHE_DIR, "pending-clean-shards.json");
const MAX_QNA_PER_SHARD = 1000;

interface ShardMeta {
  key: string;
  file: string;
  hash: string;
  bytes: number;
  count: number;
}

function stableNormalize(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(stableNormalize);
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = stableNormalize(v);
    }
    return out;
  }
  return val;
}

function isDeepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(stableNormalize(a)) === JSON.stringify(stableNormalize(b));
}

function readJsonSafe<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

function writeJsonIfChanged(
  filePath: string,
  nextObj: unknown,
  areEquivalent: (existing: unknown, incoming: unknown) => boolean = isDeepEqual
): boolean {
  const existing = readJsonSafe<unknown>(filePath);
  if (existing !== null && areEquivalent(existing, nextObj)) {
    return false;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(nextObj, null, 2) + "\n", "utf-8");
  return true;
}

function pruneDeletedFiles(
  dirPath: string,
  activeIds: Set<string>,
  suffix: string
): number {
  if (!fs.existsSync(dirPath)) return 0;
  let removed = 0;
  for (const name of fs.readdirSync(dirPath)) {
    if (name.startsWith("_") || !name.endsWith(suffix)) continue;
    const id = name.slice(0, -suffix.length);
    if (!activeIds.has(id)) {
      fs.unlinkSync(path.join(dirPath, name));
      removed++;
    }
  }
  return removed;
}

function formatEntryForDisk(
  raw: Record<string, unknown>,
  existing: Record<string, unknown> | null,
  bodyField: "question" | "text"
): Record<string, unknown> {
  const sources = getEntrySources(raw as { sources?: QnaSource[]; source?: QnaSource });
  const normalizedSources: QnaSource[] = sources.length > 0 ? sources : [{ type: "text", value: "" }];
  const useMultiSources =
    normalizedSources.length > 1 || (existing !== null && "sources" in existing && !("source" in existing));

  const out: Record<string, unknown> = {
    id: raw.id,
    ...(raw.title !== undefined && raw.title !== "" ? { title: raw.title } : {}),
    ...(bodyField === "question"
      ? { question: raw.question, answer: raw.answer }
      : { text: raw.text }),
    arc: raw.arc,
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    topics: Array.isArray(raw.topics) ? raw.topics : [],
    ...(useMultiSources ? { sources: normalizedSources } : { source: normalizedSources[0] }),
    verified: Boolean(raw.verified),
    ...(raw.dateTime ? { dateTime: raw.dateTime } : {}),
    ...(typeof raw.importance === "number" ? { importance: raw.importance } : {}),
  };
  return out;
}

function normalizeArchiveEntry(
  raw: Record<string, unknown>,
  bodyField: "question" | "text"
): Record<string, unknown> {
  const sources = getEntrySources(raw as { sources?: QnaSource[]; source?: QnaSource });
  return {
    id: raw.id,
    ...(raw.title ? { title: raw.title } : {}),
    ...(bodyField === "question"
      ? { question: raw.question, answer: raw.answer }
      : { text: raw.text }),
    arc: raw.arc,
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    topics: Array.isArray(raw.topics) ? raw.topics : [],
    sources: sources.length > 0 ? sources : [{ type: "text", value: "" }],
    verified: Boolean(raw.verified),
    ...(raw.dateTime || raw.date ? { dateTime: raw.dateTime || raw.date } : {}),
    ...(typeof raw.importance === "number" ? { importance: raw.importance } : {}),
  };
}

function syncCollectionToContent(params: {
  all: boolean;
  dirtyKeys: Set<string>;
  cfg: Record<string, unknown>;
  qnaEntries: Array<Record<string, unknown>> | null;
  trivia: Array<Record<string, unknown>> | null;
  characters: Array<Record<string, unknown>> | null;
  twitterStories: Array<Record<string, unknown>> | null;
  supplements: Record<string, Array<Record<string, unknown>>> | null;
  animeCatalog: Array<Record<string, unknown>> | null;
  animeEpisodes: Map<string, Array<Record<string, unknown>>>;
  timeline: {
    eras?: Array<Record<string, unknown>>;
    events?: Array<Record<string, unknown>>;
    ifRoutes?: Array<Record<string, unknown>>;
  } | null;
  constellations: {
    stars?: unknown[];
    constellations?: unknown[];
    characterStars?: unknown[];
  } | null;
  powerSystem: {
    categories?: Array<Record<string, unknown>>;
    entries?: Array<Record<string, unknown>>;
  } | null;
}): { written: number; deleted: number } {
  const { all, dirtyKeys } = params;
  let written = 0;
  let deleted = 0;
  const isDirty = (k: string) => all || dirtyKeys.has(k);
  const hasDirtyPrefix = (prefix: string) => all || Array.from(dirtyKeys).some((k) => k.startsWith(prefix));

  // 1. Config files
  if (isDirty("config")) {
    const map: Array<[string, string]> = [
      ["arcs", "arcs.json"],
      ["stories", "stories.json"],
      ["characters", "characters.json"],
      ["topics", "topics.json"],
      ["contributors", "contributors.json"],
      ["readingGuide", "reading-guide.json"],
    ];
    for (const [k, filename] of map) {
      if (params.cfg[k] !== undefined) {
        if (writeJsonIfChanged(path.join(CONTENT_DIR, "config", filename), params.cfg[k])) {
          written++;
        }
      }
    }
  }

  // 2. Q&As (full set checked whenever any qna-* shard changed so arc moves & deletes stay accurate)
  if (hasDirtyPrefix("qna-") && params.qnaEntries) {
    const qnaDir = path.join(CONTENT_DIR, "qna");
    const activeIds = new Set<string>();
    for (const item of params.qnaEntries) {
      const id = String(item.id);
      activeIds.add(id);
      const filePath = path.join(qnaDir, `${id}.qna.json`);
      const existing = readJsonSafe<Record<string, unknown>>(filePath);
      const formatted = formatEntryForDisk(item, existing, "question");
      if (
        writeJsonIfChanged(filePath, formatted, (a, b) =>
          isDeepEqual(
            normalizeArchiveEntry(a as Record<string, unknown>, "question"),
            normalizeArchiveEntry(b as Record<string, unknown>, "question")
          )
        )
      ) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(qnaDir, activeIds, ".qna.json");
  }

  // 3. Trivia
  if (isDirty("trivia") && params.trivia) {
    const triviaDir = path.join(CONTENT_DIR, "trivia");
    const activeIds = new Set<string>();
    for (const item of params.trivia) {
      const id = String(item.id);
      activeIds.add(id);
      const filePath = path.join(triviaDir, `${id}.trivia.json`);
      const existing = readJsonSafe<Record<string, unknown>>(filePath);
      const formatted = formatEntryForDisk(item, existing, "text");
      if (
        writeJsonIfChanged(filePath, formatted, (a, b) =>
          isDeepEqual(
            normalizeArchiveEntry(a as Record<string, unknown>, "text"),
            normalizeArchiveEntry(b as Record<string, unknown>, "text")
          )
        )
      ) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(triviaDir, activeIds, ".trivia.json");
  }

  // 4. Characters
  if (isDirty("characters") && params.characters) {
    const charDir = path.join(CONTENT_DIR, "characters");
    const activeIds = new Set<string>();
    for (const item of params.characters) {
      const id = String(item.id);
      activeIds.add(id);
      if (writeJsonIfChanged(path.join(charDir, `${id}.json`), item)) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(charDir, activeIds, ".json");
  }

  // 5. Twitter Short Stories
  if (isDirty("twitter-short-stories") && params.twitterStories) {
    const tssDir = path.join(CONTENT_DIR, "twitter-short-stories");
    const activeIds = new Set<string>();
    for (const item of params.twitterStories) {
      const id = String(item.id);
      activeIds.add(id);
      if (writeJsonIfChanged(path.join(tssDir, `${id}.json`), item)) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(tssDir, activeIds, ".json");
  }

  // 6. Supplements
  if (isDirty("supplements") && params.supplements) {
    const supDir = path.join(CONTENT_DIR, "supplements");
    const activeSlugs = new Set<string>();
    for (const [slug, items] of Object.entries(params.supplements)) {
      if (!items.length) continue;
      activeSlugs.add(slug);
      if (writeJsonIfChanged(path.join(supDir, `${slug}.json`), items)) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(supDir, activeSlugs, ".json");
  }

  // 7. Anime catalog & episodes
  if (isDirty("anime-catalog") && params.animeCatalog) {
    if (writeJsonIfChanged(path.join(CONTENT_DIR, "anime", "config.json"), params.animeCatalog)) {
      written++;
    }
  }
  for (const [seasonId, eps] of params.animeEpisodes.entries()) {
    if (!isDirty(`anime-${seasonId}`)) continue;
    const seasonDir = path.join(CONTENT_DIR, "anime", seasonId);
    const activeNums = new Set<string>();
    for (const ep of eps) {
      const num = String(ep.episodeNumber);
      activeNums.add(num);
      if (writeJsonIfChanged(path.join(seasonDir, `${num}.json`), ep)) {
        written++;
      }
    }
    deleted += pruneDeletedFiles(seasonDir, activeNums, ".json");
  }

  // 8. Timeline eras, events, and IF branches
  if (isDirty("timeline") && params.timeline) {
    const tlDir = path.join(CONTENT_DIR, "timeline");
    if (params.timeline.eras && writeJsonIfChanged(path.join(tlDir, "eras.json"), params.timeline.eras)) {
      written++;
    }
    if (params.timeline.events) {
      const byEra = new Map<string, Array<Record<string, unknown>>>();
      for (const era of params.timeline.eras || []) {
        byEra.set(String(era.id), []);
      }
      for (const ev of params.timeline.events) {
        const eraId = String(ev.eraId);
        const list = byEra.get(eraId) ?? [];
        list.push(ev);
        byEra.set(eraId, list);
      }
      for (const [eraId, events] of byEra.entries()) {
        if (writeJsonIfChanged(path.join(tlDir, `${eraId}.json`), events)) {
          written++;
        }
      }
    }
    if (params.timeline.ifRoutes) {
      const ifsDir = path.join(tlDir, "ifs");
      const activeIfs = new Set<string>();
      for (const route of params.timeline.ifRoutes) {
        const slug = String(route.slug);
        activeIfs.add(slug);
        if (writeJsonIfChanged(path.join(ifsDir, `${slug}.json`), route)) {
          written++;
        }
      }
      deleted += pruneDeletedFiles(ifsDir, activeIfs, ".json");
    }
  }

  // 9. Constellations
  if (isDirty("constellations") && params.constellations) {
    const cDir = path.join(CONTENT_DIR, "constellations");
    if (params.constellations.stars && writeJsonIfChanged(path.join(cDir, "stars.json"), params.constellations.stars)) {
      written++;
    }
    if (params.constellations.constellations && writeJsonIfChanged(path.join(cDir, "constellations.json"), params.constellations.constellations)) {
      written++;
    }
    if (params.constellations.characterStars && writeJsonIfChanged(path.join(cDir, "character-stars.json"), params.constellations.characterStars)) {
      written++;
    }
  }

  // 10. Power System
  if (isDirty("power-system") && params.powerSystem) {
    const psDir = path.join(CONTENT_DIR, "power-system");
    if (Array.isArray(params.powerSystem.categories)) {
      if (writeJsonIfChanged(path.join(psDir, "categories.json"), params.powerSystem.categories)) {
        written++;
      }
    }
    if (Array.isArray(params.powerSystem.entries)) {
      const entriesDir = path.join(psDir, "entries");
      const activeByCat = new Map<string, Set<string>>();
      for (const entry of params.powerSystem.entries) {
        const id = String(entry.id || "");
        const cat = String(entry.category || "");
        if (!id || !cat) continue;
        if (!activeByCat.has(cat)) activeByCat.set(cat, new Set());
        activeByCat.get(cat)!.add(id);
        if (writeJsonIfChanged(path.join(entriesDir, cat, `${id}.json`), entry)) {
          written++;
        }
      }
      if (fs.existsSync(entriesDir)) {
        for (const catDirName of fs.readdirSync(entriesDir)) {
          const catPath = path.join(entriesDir, catDirName);
          if (!fs.statSync(catPath).isDirectory()) continue;
          deleted += pruneDeletedFiles(catPath, activeByCat.get(catDirName) || new Set(), ".json");
        }
      }
    }
  }

  return { written, deleted };
}

function writeHashedShard(key: string, payload: unknown, count: number): ShardMeta {
  const json = JSON.stringify(payload);
  const hash = crypto.createHash("sha256").update(json).digest("hex").slice(0, 8);
  const file = `${key}.${hash}.json`;
  fs.writeFileSync(path.join(OUTPUT_DIR, file), json, "utf-8");
  return { key, file, hash, bytes: Buffer.byteLength(json, "utf-8"), count };
}

async function markClean(
  apiBase: string,
  headers: Record<string, string>,
  cleaned: Array<{ key: string; hash: string }>
) {
  if (cleaned.length === 0) return;
  const cleanRes = await fetch(`${apiBase}/api/export/mark-clean`, {
    method: "POST",
    headers,
    body: JSON.stringify({ shards: cleaned }),
  });
  if (!cleanRes.ok) {
    throw new Error(`POST /api/export/mark-clean failed (${cleanRes.status})`);
  }
}

/**
 * Pulls live data shards from the deployed Worker (`/api/export/*`) into `public/data/`,
 * optionally syncing D1 changes back into `content/` (`--sync-content`) so static builds,
 * search indexes, and Git backups stay synchronized.
 */
async function main() {
  const apiBase = (process.env.WORKER_API_URL || "").replace(/\/$/, "");
  const secret = process.env.EXPORT_SECRET || "";
  const forceAll = process.argv.includes("--all");
  const syncContent = process.argv.includes("--sync-content");
  const deferMarkClean = process.argv.includes("--defer-mark-clean");
  const markCleanOnly = process.argv.includes("--mark-clean-only");

  if (!apiBase || !secret) {
    console.error("Missing WORKER_API_URL or EXPORT_SECRET");
    process.exit(1);
  }

  const headers = {
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
  };

  if (markCleanOnly) {
    const pending = readJsonSafe<Array<{ key: string; hash: string }>>(PENDING_CLEAN_PATH);
    if (pending && pending.length > 0) {
      await markClean(apiBase, headers, pending);
      fs.rmSync(PENDING_CLEAN_PATH, { force: true });
      console.log(`✓ Marked ${pending.length} shard(s) clean in D1`);
    }
    return;
  }

  const dirtyRes = await fetch(`${apiBase}/api/export/dirty`, { headers });
  if (!dirtyRes.ok) {
    throw new Error(`GET /api/export/dirty failed (${dirtyRes.status})`);
  }
  const dirtyData = (await dirtyRes.json()) as {
    dirty: Array<{ shard_key: string }>;
  };
  const dirtyKeys = new Set(dirtyData.dirty.map((d) => d.shard_key));

  if (!forceAll && dirtyKeys.size === 0) {
    console.log("No dirty shards in D1; skipping export.");
    return;
  }

  const cfgRes = await fetch(`${apiBase}/api/export/shard/config`, { headers });
  if (!cfgRes.ok) throw new Error(`Failed to fetch config shard (${cfgRes.status})`);
  const cfg = (await cfgRes.json()) as Record<string, unknown> & {
    arcs?: Array<{ slug: string }>;
    stories?: Array<{ slug: string }>;
  };

  const animeRes = await fetch(`${apiBase}/api/export/shard/anime-catalog`, { headers });
  const animeCatalog = animeRes.ok
    ? ((await animeRes.json()) as Array<Record<string, unknown>>)
    : [];

  // Build ordered arc list covering general + arcs + stories
  const qnaArcSlugs = new Set<string>(["general"]);
  for (const a of cfg.arcs || []) qnaArcSlugs.add(a.slug);
  for (const s of cfg.stories || []) qnaArcSlugs.add(s.slug);
  for (const dk of dirtyKeys) {
    if (dk.startsWith("qna-")) qnaArcSlugs.add(dk.slice("qna-".length));
  }

  if (fs.existsSync(OUTPUT_DIR)) {
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const shards: Record<string, ShardMeta> = {};
  const cleaned: Array<{ key: string; hash: string }> = [];

  const fetchJson = async <T>(key: string): Promise<T | null> => {
    const res = await fetch(`${apiBase}/api/export/shard/${encodeURIComponent(key)}`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  };

  // Config + Anime Catalog
  shards["config"] = writeHashedShard(
    "config",
    cfg,
    ((cfg.arcs || []).length || 0) + ((cfg.stories || []).length || 0)
  );
  cleaned.push({ key: "config", hash: shards["config"].hash });

  shards["anime-catalog"] = writeHashedShard("anime-catalog", animeCatalog, animeCatalog.length);
  cleaned.push({ key: "anime-catalog", hash: shards["anime-catalog"].hash });

  // Q&As by arc (chunked >1000 cleanly while marking raw `qna-${arc}` clean)
  const allQnas: Array<Record<string, unknown>> = [];
  for (const arcSlug of Array.from(qnaArcSlugs).sort()) {
    const d1Key = `qna-${arcSlug.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    const entries = await fetchJson<Array<Record<string, unknown>>>(d1Key);
    if (!entries || entries.length === 0) continue;
    allQnas.push(...entries);

    if (entries.length <= MAX_QNA_PER_SHARD) {
      shards[d1Key] = writeHashedShard(d1Key, entries, entries.length);
      cleaned.push({ key: d1Key, hash: shards[d1Key].hash });
    } else {
      for (let i = 0; i < entries.length; i += MAX_QNA_PER_SHARD) {
        const part = Math.floor(i / MAX_QNA_PER_SHARD) + 1;
        const slice = entries.slice(i, i + MAX_QNA_PER_SHARD);
        const partKey = `${d1Key}-${part}`;
        shards[partKey] = writeHashedShard(partKey, slice, slice.length);
      }
      const combinedHash = crypto.createHash("sha256").update(JSON.stringify(entries)).digest("hex").slice(0, 8);
      cleaned.push({ key: d1Key, hash: combinedHash });
    }
  }

  const trivia = await fetchJson<Array<Record<string, unknown>>>("trivia");
  if (trivia) {
    shards["trivia"] = writeHashedShard("trivia", trivia, trivia.length);
    cleaned.push({ key: "trivia", hash: shards["trivia"].hash });
  }

  const characters = await fetchJson<Array<Record<string, unknown>>>("characters");
  if (characters) {
    shards["characters"] = writeHashedShard("characters", characters, characters.length);
    cleaned.push({ key: "characters", hash: shards["characters"].hash });
  }

  const twitterStories = await fetchJson<Array<Record<string, unknown>>>("twitter-short-stories");
  if (twitterStories) {
    shards["twitter-short-stories"] = writeHashedShard("twitter-short-stories", twitterStories, twitterStories.length);
    cleaned.push({ key: "twitter-short-stories", hash: shards["twitter-short-stories"].hash });
  }

  const supplements = await fetchJson<Record<string, Array<Record<string, unknown>>>>("supplements");
  if (supplements) {
    const count = Object.values(supplements).reduce((sum, arr) => sum + arr.length, 0);
    shards["supplements"] = writeHashedShard("supplements", supplements, count);
    cleaned.push({ key: "supplements", hash: shards["supplements"].hash });
  }

  const animeEpisodes = new Map<string, Array<Record<string, unknown>>>();
  for (const season of animeCatalog) {
    const seasonId = String(season.id);
    const key = `anime-${seasonId}`;
    const eps = await fetchJson<Array<Record<string, unknown>>>(key);
    if (eps) {
      animeEpisodes.set(seasonId, eps);
      shards[key] = writeHashedShard(key, eps, eps.length);
      cleaned.push({ key, hash: shards[key].hash });
    }
  }

  const timeline = await fetchJson<{
    eras?: Array<Record<string, unknown>>;
    events?: Array<Record<string, unknown>>;
    ifRoutes?: Array<Record<string, unknown>>;
  }>("timeline");
  if (timeline) {
    shards["timeline"] = writeHashedShard("timeline", timeline, (timeline.events || []).length);
    cleaned.push({ key: "timeline", hash: shards["timeline"].hash });
  }

  const constellations = await fetchJson<{
    stars?: unknown[];
    constellations?: unknown[];
    characterStars?: unknown[];
  }>("constellations");
  if (constellations) {
    shards["constellations"] = writeHashedShard("constellations", constellations, (constellations.stars || []).length);
    cleaned.push({ key: "constellations", hash: shards["constellations"].hash });
  }

  const powerSystem = await fetchJson<{
    categories?: Array<Record<string, unknown>>;
    entries?: Array<Record<string, unknown>>;
  }>("power-system");
  if (powerSystem) {
    shards["power-system"] = writeHashedShard("power-system", powerSystem, (powerSystem.entries || []).length);
    cleaned.push({ key: "power-system", hash: shards["power-system"].hash });
  }

  const totalBytes = Object.values(shards).reduce((sum, s) => sum + s.bytes, 0);
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalBytes,
    shards,
  };
  fs.writeFileSync(path.join(OUTPUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");

  if (syncContent) {
    const stats = syncCollectionToContent({
      all: forceAll,
      dirtyKeys,
      cfg,
      qnaEntries: allQnas,
      trivia,
      characters,
      twitterStories,
      supplements,
      animeCatalog,
      animeEpisodes,
      timeline,
      constellations,
      powerSystem,
    });
    console.log(`✓ Synced content/ JSONs (${stats.written} written/updated, ${stats.deleted} deleted)`);
  }

  if (deferMarkClean) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(PENDING_CLEAN_PATH, JSON.stringify(cleaned, null, 2), "utf-8");
    console.log(`✓ Synced ${cleaned.length} shards (${(totalBytes / 1024).toFixed(1)} KB) [mark-clean deferred]`);
  } else {
    await markClean(apiBase, headers, cleaned);
    console.log(`✓ Synced ${cleaned.length} shards (${(totalBytes / 1024).toFixed(1)} KB) to public/data/`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
