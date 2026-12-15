import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  getAllArcs,
  getAllCharacters,
  getAllCharacterProfiles,
  getAllContributors,
  getAllIfRoutes,
  getAllQnas,
  getAllTopics,
  getAllTrivia,
  getAllTwitterShortStories,
  getReadingGuide,
  getSupplements,
  getTimelineData,
} from "../lib/content-loader";
import { getAnimeCatalog, getSeasonEpisodes } from "../lib/anime-loader";
import {
  getAllCharacterStars,
  getAllConstellations,
  getAllStars,
} from "../lib/constellation-loader";
import {
  getAllPowerSystemCategories,
  getAllPowerSystemEntries,
} from "../lib/power-system-loader";

const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "data");

export interface ShardMeta {
  key: string;
  file: string;
  hash: string;
  bytes: number;
  count: number;
}

export interface DataManifest {
  version: number;
  generatedAt: string;
  totalBytes: number;
  shards: Record<string, ShardMeta>;
}

function writeHashedShard(
  dir: string,
  key: string,
  payload: unknown,
  count: number
): ShardMeta {
  const json = JSON.stringify(payload);
  const hash = crypto.createHash("sha256").update(json).digest("hex").slice(0, 8);
  const file = `${key}.${hash}.json`;
  fs.writeFileSync(path.join(dir, file), json, "utf-8");
  return {
    key,
    file,
    hash,
    bytes: Buffer.byteLength(json, "utf-8"),
    count,
  };
}

export function exportShards(outDir = OUTPUT_DIR): DataManifest {
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });

  const shards: Record<string, ShardMeta> = {};

  // 1. Config registries
  const arcs = getAllArcs();
  const stories = getAllIfRoutes();
  const configPayload = {
    arcs,
    stories,
    characters: getAllCharacters(),
    topics: getAllTopics(),
    contributors: getAllContributors(),
    readingGuide: getReadingGuide(),
  };
  shards["config"] = writeHashedShard(
    outDir,
    "config",
    configPayload,
    arcs.length + stories.length
  );

  // 2. Q&A sharded by arc (+ max 1000 entries/chunk so shards stay < 2 MB even at 20x)
  const MAX_QNA_PER_SHARD = 1000;
  const allQnas = getAllQnas();
  const qnaByArc = new Map<string, typeof allQnas>();
  for (const entry of allQnas) {
    const bucket = qnaByArc.get(entry.arc) ?? [];
    bucket.push(entry);
    qnaByArc.set(entry.arc, bucket);
  }
  for (const [arcSlug, entries] of Array.from(qnaByArc.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const safeArc = arcSlug.replace(/[^a-zA-Z0-9_-]/g, "_");
    if (entries.length <= MAX_QNA_PER_SHARD) {
      const key = `qna-${safeArc}`;
      shards[key] = writeHashedShard(outDir, key, entries, entries.length);
    } else {
      for (let i = 0; i < entries.length; i += MAX_QNA_PER_SHARD) {
        const part = Math.floor(i / MAX_QNA_PER_SHARD) + 1;
        const slice = entries.slice(i, i + MAX_QNA_PER_SHARD);
        const key = `qna-${safeArc}-${part}`;
        shards[key] = writeHashedShard(outDir, key, slice, slice.length);
      }
    }
  }

  // 3. Trivia, Characters, Twitter Short Stories, Supplements
  const trivia = getAllTrivia();
  shards["trivia"] = writeHashedShard(outDir, "trivia", trivia, trivia.length);

  const characters = getAllCharacterProfiles();
  shards["characters"] = writeHashedShard(
    outDir,
    "characters",
    characters,
    characters.length
  );

  const twitterStories = getAllTwitterShortStories();
  shards["twitter-short-stories"] = writeHashedShard(
    outDir,
    "twitter-short-stories",
    twitterStories,
    twitterStories.length
  );

  const supplementsBySlug: Record<string, ReturnType<typeof getSupplements>> = {};
  let supplementsCount = 0;
  for (const story of stories) {
    const list = getSupplements(story.slug);
    if (list.length > 0) {
      supplementsBySlug[story.slug] = list;
      supplementsCount += list.length;
    }
  }
  shards["supplements"] = writeHashedShard(
    outDir,
    "supplements",
    supplementsBySlug,
    supplementsCount
  );

  // 4. Anime catalog + per-season episode shards
  const animeCatalog = getAnimeCatalog();
  shards["anime-catalog"] = writeHashedShard(
    outDir,
    "anime-catalog",
    animeCatalog,
    animeCatalog.length
  );
  for (const season of animeCatalog) {
    const episodes = getSeasonEpisodes(season.id);
    const key = `anime-${season.id}`;
    shards[key] = writeHashedShard(outDir, key, episodes, episodes.length);
  }

  // 5. Timeline & Constellations
  const timeline = getTimelineData();
  shards["timeline"] = writeHashedShard(
    outDir,
    "timeline",
    timeline,
    timeline.events.length
  );

  const constellationsPayload = {
    stars: getAllStars(),
    constellations: getAllConstellations(),
    characterStars: getAllCharacterStars(),
  };
  shards["constellations"] = writeHashedShard(
    outDir,
    "constellations",
    constellationsPayload,
    constellationsPayload.stars.length
  );

  const powerSystemPayload = {
    categories: getAllPowerSystemCategories(),
    entries: getAllPowerSystemEntries(),
  };
  shards["power-system"] = writeHashedShard(
    outDir,
    "power-system",
    powerSystemPayload,
    powerSystemPayload.entries.length
  );

  const totalBytes = Object.values(shards).reduce((sum, s) => sum + s.bytes, 0);
  const manifest: DataManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalBytes,
    shards,
  };

  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf-8"
  );

  return manifest;
}

if (require.main === module) {
  const manifest = exportShards();
  const shardList = Object.values(manifest.shards);
  const maxBytes = Math.max(...shardList.map((s) => s.bytes), 0);
  console.log(
    `✓ Exported ${shardList.length} shards to public/data/ (${(
      manifest.totalBytes / 1024
    ).toFixed(1)} KB total, max shard ${(maxBytes / 1024).toFixed(1)} KB)`
  );
}
