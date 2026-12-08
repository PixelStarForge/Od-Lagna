import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT_DIR = path.resolve(__dirname, "..");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "data");

/**
 * Pulls live data shards from the deployed Worker (`/api/export/*`) into `public/data/`
 * so GitHub Actions Direct Upload (`wrangler pages deploy`) publishes fresh D1 edits
 * without counting against Cloudflare Pages' 500 Git-build/month limit.
 */
async function main() {
  const apiBase = (process.env.WORKER_API_URL || "").replace(/\/$/, "");
  const secret = process.env.EXPORT_SECRET || "";
  const forceAll = process.argv.includes("--all");

  if (!apiBase || !secret) {
    console.error("Missing WORKER_API_URL or EXPORT_SECRET");
    process.exit(1);
  }

  const headers = {
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
  };

  const dirtyRes = await fetch(`${apiBase}/api/export/dirty`, { headers });
  if (!dirtyRes.ok) {
    throw new Error(`GET /api/export/dirty failed (${dirtyRes.status})`);
  }
  const dirtyData = (await dirtyRes.json()) as {
    dirty: Array<{ shard_key: string }>;
  };

  if (!forceAll && dirtyData.dirty.length === 0) {
    console.log("No dirty shards in D1; skipping export.");
    return;
  }

  // Export config first to discover all arc/season keys if doing full export
  const cfgRes = await fetch(`${apiBase}/api/export/shard/config`, { headers });
  if (!cfgRes.ok) throw new Error(`Failed to fetch config shard (${cfgRes.status})`);
  const cfg = (await cfgRes.json()) as {
    arcs?: Array<{ slug: string }>;
    stories?: Array<{ slug: string }>;
  };

  const animeRes = await fetch(`${apiBase}/api/export/shard/anime-catalog`, { headers });
  const animeCatalog = animeRes.ok
    ? ((await animeRes.json()) as Array<{ id: string }>)
    : [];

  const keys = new Set<string>([
    "config",
    "trivia",
    "characters",
    "twitter-short-stories",
    "supplements",
    "anime-catalog",
    "timeline",
    "constellations",
    "qna-general-1",
  ]);
  for (const a of cfg.arcs || []) keys.add(`qna-${a.slug}`);
  for (const s of cfg.stories || []) keys.add(`qna-${s.slug}`);
  for (const season of animeCatalog) keys.add(`anime-${season.id}`);
  for (const d of dirtyData.dirty) keys.add(d.shard_key);

  if (fs.existsSync(OUTPUT_DIR)) {
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const shards: Record<string, { key: string; file: string; hash: string; bytes: number; count: number }> = {};
  const cleaned: Array<{ key: string; hash: string }> = [];

  for (const key of Array.from(keys).sort()) {
    const res = await fetch(`${apiBase}/api/export/shard/${encodeURIComponent(key)}`, { headers });
    if (!res.ok) continue;
    const payload = await res.json();
    if (Array.isArray(payload) && payload.length === 0 && key.startsWith("qna-")) {
      continue;
    }
    const json = JSON.stringify(payload);
    const hash = crypto.createHash("sha256").update(json).digest("hex").slice(0, 8);
    const file = `${key}.${hash}.json`;
    fs.writeFileSync(path.join(OUTPUT_DIR, file), json, "utf-8");
    const count = Array.isArray(payload) ? payload.length : 1;
    shards[key] = { key, file, hash, bytes: Buffer.byteLength(json, "utf-8"), count };
    cleaned.push({ key, hash });
  }

  const totalBytes = Object.values(shards).reduce((sum, s) => sum + s.bytes, 0);
  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalBytes,
    shards,
  };
  fs.writeFileSync(path.join(OUTPUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");

  const cleanRes = await fetch(`${apiBase}/api/export/mark-clean`, {
    method: "POST",
    headers,
    body: JSON.stringify({ shards: cleaned }),
  });
  if (!cleanRes.ok) {
    throw new Error(`POST /api/export/mark-clean failed (${cleanRes.status})`);
  }

  console.log(`✓ Synced ${cleaned.length} shards (${(totalBytes / 1024).toFixed(1)} KB) to public/data/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
