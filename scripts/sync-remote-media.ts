import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(__dirname, "..");
const CACHE_DIR = path.join(ROOT_DIR, ".cache");
const PENDING_MEDIA_PATH = path.join(CACHE_DIR, "pending-media-sync.json");
const MEDIA_ID_RE = /^[a-f0-9]{16}$/;
const MARK_BATCH_SIZE = 500;

const DEFAULT_HEADERS_CONTENT = `# Immutable content-hashed media assets
/v1/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
  Access-Control-Allow-Origin: *

# Short-lived manifest index
/manifest.json
  Cache-Control: public, max-age=60, stale-while-revalidate=300
  X-Content-Type-Options: nosniff
  Access-Control-Allow-Origin: *
`;

export interface PendingMediaRecord {
  mediaId: string;
  format: "webp" | "gif";
  width: number;
  height: number;
  dominantColor?: string | null;
  hasAlpha?: boolean;
  fullSize: number;
  thumbSize: number;
  creditName?: string | null;
  creditUrl?: string | null;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  sourceType?: string;
  createdAt?: string;
  syncedAt?: string | null;
}

export interface RemovedMediaRecord {
  mediaId: string;
  format: "webp" | "gif";
  removedAt?: string | null;
}

export interface MediaManifestAsset {
  format: "webp" | "gif";
  width: number;
  height: number;
  dominantColor: string | null;
  hasAlpha: boolean;
  fullSize: number;
  thumbSize: number;
  fullPath: string;
  thumbPath: string;
  creditName: string | null;
  creditUrl: string | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceType: string;
  syncedAt: string;
}

export interface MediaManifest {
  version: 1;
  updatedAt: string;
  assets: Record<string, MediaManifestAsset>;
}

interface PendingMarkState {
  pendingIds: string[];
  removedIds: string[];
}

function assertValidMediaId(mediaId: string): void {
  if (!MEDIA_ID_RE.test(mediaId)) {
    throw new Error(`Invalid mediaId: "${mediaId}"`);
  }
}

function isWebpBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  );
}

function isGifBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && // G
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x38 && // 8
    (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
    bytes[5] === 0x61 // a
  );
}

function assertValidMediaBytes(
  bytes: Uint8Array,
  expectedFormat: "webp" | "gif",
  mediaId: string,
  variant: "full" | "thumb"
): void {
  if (bytes.length === 0) {
    throw new Error(
      `Refusing to write empty blob for ${mediaId} (${variant}, expected ${expectedFormat})`
    );
  }
  if (expectedFormat === "webp" && !isWebpBytes(bytes)) {
    throw new Error(
      `Refusing to write invalid WebP magic bytes for ${mediaId} (${variant})`
    );
  }
  if (expectedFormat === "gif" && !isGifBytes(bytes)) {
    throw new Error(
      `Refusing to write invalid GIF magic bytes for ${mediaId} (${variant})`
    );
  }
}

function readJsonSafe<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

function loadManifest(manifestPath: string): MediaManifest {
  let raw: string;
  try {
    raw = fs.readFileSync(manifestPath, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        version: 1,
        updatedAt: new Date().toISOString(),
        assets: {},
      };
    }
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Corrupt manifest.json at ${manifestPath}: ${(err as Error).message}`
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    !("assets" in parsed)
  ) {
    throw new Error(
      `Invalid manifest.json at ${manifestPath}: expected an object with an "assets" object`
    );
  }

  const record = parsed as Partial<MediaManifest>;
  if (!record.assets || typeof record.assets !== "object" || Array.isArray(record.assets)) {
    throw new Error(
      `Invalid manifest.json at ${manifestPath}: "assets" must be a plain object`
    );
  }

  return {
    version: 1,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
    assets: { ...record.assets } as Record<string, MediaManifestAsset>,
  };
}

function unlinkIfExists(filePath: string): boolean {
  try {
    fs.unlinkSync(filePath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw err;
  }
}

function sortAssets(assets: Record<string, MediaManifestAsset>): Record<string, MediaManifestAsset> {
  const sorted: Record<string, MediaManifestAsset> = {};
  for (const key of Object.keys(assets).sort()) {
    sorted[key] = assets[key];
  }
  return sorted;
}

export async function applyMediaSyncPlan(params: {
  mediaDir: string;
  pending: PendingMediaRecord[];
  removed: RemovedMediaRecord[];
  fetchBlob: (mediaId: string, variant: "full" | "thumb") => Promise<Uint8Array>;
}): Promise<{
  written: string[];
  skipped: string[];
  deleted: string[];
  manifestCount: number;
}> {
  const { mediaDir, pending, removed, fetchBlob } = params;

  for (const item of pending) {
    assertValidMediaId(item.mediaId);
  }
  for (const item of removed) {
    assertValidMediaId(item.mediaId);
  }

  const publicDir = path.join(mediaDir, "public");
  const v1Dir = path.join(publicDir, "v1");
  const manifestPath = path.join(publicDir, "manifest.json");
  const headersPath = path.join(publicDir, "_headers");

  if (pending.length === 0 && removed.length === 0) {
    const manifest = loadManifest(manifestPath);
    return {
      written: [],
      skipped: [],
      deleted: [],
      manifestCount: Object.keys(manifest.assets).length,
    };
  }

  fs.mkdirSync(v1Dir, { recursive: true });
  if (!fs.existsSync(headersPath)) {
    fs.writeFileSync(headersPath, DEFAULT_HEADERS_CONTENT, "utf-8");
  }

  const manifest = loadManifest(manifestPath);
  const nextAssets: Record<string, MediaManifestAsset> = { ...manifest.assets };
  const removedIds = new Set(removed.map((item) => item.mediaId));
  const now = new Date().toISOString();

  const written: string[] = [];
  const skipped: string[] = [];
  const deleted: string[] = [];

  for (const item of pending) {
    if (removedIds.has(item.mediaId)) {
      continue;
    }

    const fullExt = item.format === "gif" ? "gif" : "webp";
    const variants: Array<{
      variant: "full" | "thumb";
      relPath: string;
      expectedFormat: "webp" | "gif";
    }> = [
      { variant: "full", relPath: `v1/${item.mediaId}-full.${fullExt}`, expectedFormat: fullExt },
      { variant: "thumb", relPath: `v1/${item.mediaId}-thumb.webp`, expectedFormat: "webp" },
    ];

    const toWrite: Array<{ absPath: string; relPath: string; bytes: Uint8Array }> = [];
    for (const { variant, relPath, expectedFormat } of variants) {
      const absPath = path.join(publicDir, relPath);
      if (fs.existsSync(absPath)) {
        skipped.push(relPath);
        continue;
      }
      const bytes = await fetchBlob(item.mediaId, variant);
      assertValidMediaBytes(bytes, expectedFormat, item.mediaId, variant);
      toWrite.push({ absPath, relPath, bytes });
    }
    for (const { absPath, relPath, bytes } of toWrite) {
      fs.writeFileSync(absPath, bytes);
      written.push(relPath);
    }

    const existingEntry = nextAssets[item.mediaId];
    nextAssets[item.mediaId] = {
      format: fullExt,
      width: item.width,
      height: item.height,
      dominantColor: item.dominantColor ?? null,
      hasAlpha: Boolean(item.hasAlpha),
      fullSize: item.fullSize,
      thumbSize: item.thumbSize,
      fullPath: `v1/${item.mediaId}-full.${fullExt}`,
      thumbPath: `v1/${item.mediaId}-thumb.webp`,
      creditName: item.creditName ?? null,
      creditUrl: item.creditUrl ?? null,
      sourceLabel: item.sourceLabel ?? null,
      sourceUrl: item.sourceUrl ?? null,
      sourceType: item.sourceType ?? "other",
      syncedAt: existingEntry?.syncedAt ?? item.syncedAt ?? now,
    };
  }

  for (const item of removed) {
    const fullExt = item.format === "gif" ? "gif" : "webp";
    const candidates = new Set<string>([
      `v1/${item.mediaId}-full.${fullExt}`,
      `v1/${item.mediaId}-thumb.webp`,
    ]);
    const existingFormat = nextAssets[item.mediaId]?.format;
    if (existingFormat && existingFormat !== fullExt) {
      candidates.add(`v1/${item.mediaId}-full.${existingFormat}`);
    }

    for (const relPath of candidates) {
      const absPath = path.join(publicDir, relPath);
      if (unlinkIfExists(absPath)) {
        deleted.push(relPath);
      }
    }

    delete nextAssets[item.mediaId];
  }

  const sortedAssets = sortAssets(nextAssets);
  const nextManifest: MediaManifest = {
    version: 1,
    updatedAt: now,
    assets: sortedAssets,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(nextManifest, null, 2) + "\n", "utf-8");

  return {
    written,
    skipped,
    deleted,
    manifestCount: Object.keys(sortedAssets).length,
  };
}

function writeGithubOutput(outputs: Record<string, string | number | boolean>): void {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) return;
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${v}`);
  fs.appendFileSync(outputPath, lines.join("\n") + "\n", "utf-8");
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function fetchMediaLists(
  apiBase: string,
  headers: Record<string, string>
): Promise<{ pending: PendingMediaRecord[]; removed: RemovedMediaRecord[] }> {
  const [pendingRes, removedRes] = await Promise.all([
    fetch(`${apiBase}/api/export/media/pending`, { headers }),
    fetch(`${apiBase}/api/export/media/removed`, { headers }),
  ]);

  if (!pendingRes.ok) {
    throw new Error(`GET /api/export/media/pending failed (${pendingRes.status})`);
  }
  if (!removedRes.ok) {
    throw new Error(`GET /api/export/media/removed failed (${removedRes.status})`);
  }

  const pendingJson = (await pendingRes.json()) as { items?: unknown } | null;
  const removedJson = (await removedRes.json()) as { items?: unknown } | null;

  if (!pendingJson || typeof pendingJson !== "object" || !Array.isArray(pendingJson.items)) {
    throw new Error("GET /api/export/media/pending returned unexpected shape: expected { items: [...] }");
  }
  if (!removedJson || typeof removedJson !== "object" || !Array.isArray(removedJson.items)) {
    throw new Error("GET /api/export/media/removed returned unexpected shape: expected { items: [...] }");
  }

  return {
    pending: pendingJson.items as PendingMediaRecord[],
    removed: removedJson.items as RemovedMediaRecord[],
  };
}

async function postMarkIds(
  apiBase: string,
  headers: Record<string, string>,
  endpoint: "/api/export/media/mark-synced" | "/api/export/media/mark-purged",
  mediaIds: string[]
): Promise<number> {
  let totalUpdated = 0;
  for (const batch of chunk(mediaIds, MARK_BATCH_SIZE)) {
    const res = await fetch(`${apiBase}${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ mediaIds: batch }),
    });
    if (!res.ok) {
      throw new Error(`POST ${endpoint} failed (${res.status})`);
    }
    const body = (await res.json()) as { updated?: number };
    totalUpdated += typeof body.updated === "number" ? body.updated : 0;
  }
  return totalUpdated;
}

/**
 * Syncs staged pending media BLOBs and takedown deletions between D1 (`/api/export/media/*`)
 * and the `PixelStarForge/od-lagna-media` Pages repository.
 *
 * Only `--mark-only` calls `mark-synced` / `mark-purged`, so the workflow can run it strictly
 * after both `wrangler pages deploy` and `git push` succeed (keeping retries idempotent).
 */
async function main(): Promise<void> {
  const apiBase = (process.env.WORKER_API_URL || "").replace(/\/+$/, "");
  const secret = process.env.EXPORT_SECRET || "";
  const mediaRepoDir = process.env.MEDIA_REPO_DIR || "";

  const checkOnly = process.argv.includes("--check-only");
  const dryRun = process.argv.includes("--dry-run");
  const deploy = process.argv.includes("--deploy");
  const markOnly = process.argv.includes("--mark-only");

  if (!apiBase || !secret) {
    console.error("Missing WORKER_API_URL or EXPORT_SECRET");
    process.exit(1);
  }

  const headers = {
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
  };

  if (markOnly) {
    const state = readJsonSafe<PendingMarkState>(PENDING_MEDIA_PATH);
    if (!state || (state.pendingIds.length === 0 && state.removedIds.length === 0)) {
      console.log("No pending media sync state to mark.");
      return;
    }

    const syncedUpdated =
      state.pendingIds.length > 0
        ? await postMarkIds(apiBase, headers, "/api/export/media/mark-synced", state.pendingIds)
        : 0;
    const purgedUpdated =
      state.removedIds.length > 0
        ? await postMarkIds(apiBase, headers, "/api/export/media/mark-purged", state.removedIds)
        : 0;

    fs.rmSync(PENDING_MEDIA_PATH, { force: true });
    console.log(
      `✓ Marked media state in D1 (${syncedUpdated}/${state.pendingIds.length} synced, ${purgedUpdated}/${state.removedIds.length} purged)`
    );
    return;
  }

  const { pending, removed } = await fetchMediaLists(apiBase, headers);
  const hasChanges = pending.length > 0 || removed.length > 0;

  writeGithubOutput({
    has_changes: hasChanges,
    pending_count: pending.length,
    removed_count: removed.length,
  });

  if (checkOnly) {
    console.log(`Media check: pending=${pending.length}, removed=${removed.length}`);
    return;
  }

  if (!hasChanges) {
    fs.rmSync(PENDING_MEDIA_PATH, { force: true });
    console.log("No pending or removed media in D1; skipping sync.");
    return;
  }

  if (dryRun) {
    console.log(
      `[dry-run] Would sync ${pending.length} pending upload(s) and purge ${removed.length} removed asset(s).`
    );
    if (pending.length > 0) {
      console.log("  pending:", pending.map((p) => `${p.mediaId}.${p.format}`).join(", "));
    }
    if (removed.length > 0) {
      console.log("  removed:", removed.map((r) => `${r.mediaId}.${r.format}`).join(", "));
    }
    return;
  }

  if (!mediaRepoDir) {
    console.error("Missing MEDIA_REPO_DIR");
    process.exit(1);
  }

  const fetchBlob = async (mediaId: string, variant: "full" | "thumb"): Promise<Uint8Array> => {
    const res = await fetch(`${apiBase}/api/export/media/blob/${mediaId}/${variant}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!res.ok) {
      throw new Error(`GET /api/export/media/blob/${mediaId}/${variant} failed (${res.status})`);
    }
    return new Uint8Array(await res.arrayBuffer());
  };

  const result = await applyMediaSyncPlan({
    mediaDir: mediaRepoDir,
    pending,
    removed,
    fetchBlob,
  });

  const removedIdSet = new Set(removed.map((r) => r.mediaId));
  const markState: PendingMarkState = {
    pendingIds: pending.filter((p) => !removedIdSet.has(p.mediaId)).map((p) => p.mediaId),
    removedIds: removed.map((r) => r.mediaId),
  };

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(PENDING_MEDIA_PATH, JSON.stringify(markState, null, 2) + "\n", "utf-8");

  console.log(
    `✓ Prepared media repo (${result.written.length} written, ${result.skipped.length} skipped, ${result.deleted.length} deleted, ${result.manifestCount} total in manifest) [mark deferred]`
  );

  if (deploy) {
    execFileSync(
      "npx",
      ["--yes", "wrangler@4", "pages", "deploy", "public", "--project-name=od-lagna-media", "--branch=main"],
      { cwd: mediaRepoDir, stdio: "inherit" }
    );
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
