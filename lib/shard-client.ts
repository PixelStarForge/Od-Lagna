import type {
  CharacterDetail,
  Contributor,
  EpisodeCommentary,
  IfRouteConfig,
  QnaEntry,
  SupplementEntry,
  TimelineEra,
  TimelineEvent,
  TimelineIfRoute,
  TriviaEntry,
  TwitterShortStory,
} from "./schema";
import type {
  CharacterStarRecord,
  ConstellationRecord,
  StarRecord,
} from "./constellation-schema";
import type {
  PowerSystemCategoryOverview,
  PowerSystemEntry,
} from "./power-system-schema";

const SHARD_CACHE_NAME = "od-lagna-shards-v1";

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

export interface OverlayEdit<T> {
  deleted: boolean;
  entry: T;
}

export interface RecentEditsPayload {
  since: string;
  qnas: Array<OverlayEdit<QnaEntry>>;
  trivia: Array<OverlayEdit<TriviaEntry>>;
  timelineEvents: Array<OverlayEdit<TimelineEvent> & { id: string }>;
  animeEpisodes?: Array<OverlayEdit<EpisodeCommentary> & { id: string; seasonId: string }>;
  characters?: Array<OverlayEdit<CharacterDetail> & { id: string }>;
  twitterStories?: Array<OverlayEdit<TwitterShortStory> & { id: string }>;
  supplements?: Array<OverlayEdit<SupplementEntry> & { id: string; storySlug: string }>;
  stories?: Array<OverlayEdit<IfRouteConfig> & { slug: string }>;
  timelineEras?: Array<OverlayEdit<TimelineEra> & { id: string }>;
  timelineIfRoutes?: Array<OverlayEdit<TimelineIfRoute> & { slug: string }>;
  contributors?: Contributor[];
  constellationData?: {
    stars?: StarRecord[];
    constellations?: ConstellationRecord[];
    characterStars?: CharacterStarRecord[];
  };
  powerSystemCategories?: PowerSystemCategoryOverview[];
  powerSystemEntries?: Array<OverlayEdit<PowerSystemEntry> & { id: string }>;
  pendingMediaIds?: string[];
  removedMediaIds?: string[];
}

export function mergeOverlayEntries<T extends { id: string }>(
  base: T[],
  edits: Array<OverlayEdit<T>>
): T[] {
  if (!edits || edits.length === 0) return base;
  const map = new Map<string, OverlayEdit<T>>();
  for (const edit of edits) {
    if (edit.entry?.id) {
      map.set(edit.entry.id, edit);
    }
  }
  const merged: T[] = [];
  const seen = new Set<string>();
  for (const item of base) {
    const patch = map.get(item.id);
    seen.add(item.id);
    if (patch) {
      if (!patch.deleted) merged.push(patch.entry);
    } else {
      merged.push(item);
    }
  }
  for (const [id, patch] of map.entries()) {
    if (!seen.has(id) && !patch.deleted) {
      merged.unshift(patch.entry);
    }
  }
  return merged;
}

export async function fetchDataManifest(): Promise<DataManifest | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/data/manifest.json", { cache: "no-cache" });
    if (!res.ok) return null;
    return (await res.json()) as DataManifest;
  } catch {
    return null;
  }
}

/**
 * Fetches a hashed static shard using the browser Cache API (never localStorage,
 * which caps at ~5-10 MB and would throw QuotaExceededError at 20x data).
 */
export async function fetchShard<T>(key: string, manifest?: DataManifest | null): Promise<T | null> {
  if (typeof window === "undefined") return null;
  const mf = manifest ?? (await fetchDataManifest());
  const meta = mf?.shards[key];
  if (!meta) return null;

  const url = `/data/${meta.file}`;
  try {
    if ("caches" in window) {
      const cache = await caches.open(SHARD_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        return (await cached.json()) as T;
      }
      const res = await fetch(url);
      if (!res.ok) return null;
      await cache.put(url, res.clone());
      return (await res.json()) as T;
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchRecentEdits(
  apiBaseUrl: string,
  since?: string
): Promise<RecentEditsPayload | null> {
  if (typeof window === "undefined") return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  try {
    const base = apiBaseUrl.replace(/\/$/, "");
    const qs = since ? `?since=${encodeURIComponent(since)}` : "";
    const res = await fetch(`${base}/api/recent-edits${qs}`);
    if (!res.ok) return null;
    return (await res.json()) as RecentEditsPayload;
  } catch {
    return null;
  }
}
