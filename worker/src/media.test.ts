import assert from "node:assert/strict";
import {
  computeMediaId,
  detectImageFormat,
  handleAdminMediaList,
  handleAdminMediaPatch,
  handleAdminMediaUpload,
  handleMediaExportRoutes,
  handlePublicMediaRead,
  MEDIA_MAX_FULL_BYTES,
  MEDIA_MAX_THUMB_BYTES,
  propagateMediaAttribution,
} from "./media";

function makeWebpBytes(extra = 16): Uint8Array {
  // Valid RIFF....WEBP header followed by dummy payload bytes
  const buf = new Uint8Array(12 + extra);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  buf.set([0x10, 0x00, 0x00, 0x00], 4);
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  for (let i = 0; i < extra; i++) buf[12 + i] = (i * 7 + 3) & 0xff;
  return buf;
}

function makeGifBytes(version: "87a" | "89a" = "89a", extra = 16): Uint8Array {
  const header = version === "87a" ? "GIF87a" : "GIF89a";
  const buf = new Uint8Array(6 + extra);
  for (let i = 0; i < 6; i++) buf[i] = header.charCodeAt(i);
  for (let i = 0; i < extra; i++) buf[6 + i] = (i * 11 + 5) & 0xff;
  return buf;
}

function toBlobPart(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function buildUploadRequest(params: {
  full: Uint8Array;
  thumb: Uint8Array;
  fullType?: string;
  thumbType?: string;
  metadata: Record<string, unknown>;
}): Request {
  const form = new FormData();
  form.append(
    "full",
    new File([toBlobPart(params.full)], "full.bin", {
      type: params.fullType ?? "image/webp",
    })
  );
  form.append(
    "thumb",
    new File([toBlobPart(params.thumb)], "thumb.webp", {
      type: params.thumbType ?? "image/webp",
    })
  );
  form.append("metadata", JSON.stringify(params.metadata));
  return new Request("https://api.example.com/api/admin/media", {
    method: "POST",
    body: form,
  });
}

interface StoredMediaRow {
  media_id: string;
  status: string;
  format: string;
  width: number;
  height: number;
  dominant_color: string | null;
  has_alpha: number;
  full_size: number;
  thumb_size: number;
  full_blob: ArrayBuffer | Uint8Array | number[] | null;
  thumb_blob: ArrayBuffer | Uint8Array | number[] | null;
  credit_name: string | null;
  credit_url: string | null;
  source_label: string | null;
  source_url: string | null;
  source_type: string;
  permission_note: string | null;
  created_at: string;
  created_by: string | null;
  synced_at: string | null;
  removed_at: string | null;
  purged_at: string | null;
}

interface EntityRow {
  key: string;
  data_json: string;
  deleted_at: string | null;
}

interface AuditEntry {
  adminId: string;
  targetType: string;
  targetId: string;
  action: string;
  beforeJson: string | null;
  afterJson: string | null;
}

function createInMemoryMediaDb() {
  const media = new Map<string, StoredMediaRow>();
  const dirtyShards = new Set<string>();
  const auditLogs: AuditEntry[] = [];
  const tables: Record<string, EntityRow[]> = {
    characters: [],
    timeline_events: [],
    timeline_if_routes: [],
    power_system_categories: [],
    power_system_entries: [],
  };

  let clock = 0;
  const now = () => `2026-12-25 00:00:${String(++clock).padStart(2, "0")}`;

  function filterMedia(sql: string, args: unknown[]): StoredMediaRow[] {
    let rows = Array.from(media.values());
    let argIdx = 0;

    if (sql.includes("WHERE media_id = ?")) {
      const id = String(args[argIdx++]);
      rows = rows.filter((r) => r.media_id === id);
    } else {
      if (sql.includes("status = 'pending'")) {
        rows = rows.filter((r) => r.status === "pending");
      } else if (sql.includes("status = 'removed'")) {
        rows = rows.filter((r) => r.status === "removed");
      }
      if (sql.includes("status = ?")) {
        const s = String(args[argIdx++]);
        rows = rows.filter((r) => r.status === s);
      }
      if (sql.includes("source_type = ?")) {
        const st = String(args[argIdx++]);
        rows = rows.filter((r) => r.source_type === st);
      }
      if (sql.includes("format = ?")) {
        const fmt = String(args[argIdx++]);
        rows = rows.filter((r) => r.format === fmt);
      }
      if (sql.includes("LOWER(COALESCE(credit_name, '')) LIKE ?")) {
        const pattern = String(args[argIdx++]).replace(/^%|%$/g, "").toLowerCase();
        argIdx += 2; // source_label + media_id params
        rows = rows.filter(
          (r) =>
            (r.credit_name ?? "").toLowerCase().includes(pattern) ||
            (r.source_label ?? "").toLowerCase().includes(pattern) ||
            r.media_id.toLowerCase().includes(pattern)
        );
      }
    }

    if (sql.includes("ORDER BY created_at DESC")) {
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.media_id.localeCompare(b.media_id));
    } else if (sql.includes("ORDER BY created_at ASC")) {
      rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.media_id.localeCompare(b.media_id));
    } else if (sql.includes("ORDER BY removed_at ASC")) {
      rows.sort((a, b) => (a.removed_at ?? "").localeCompare(b.removed_at ?? "") || a.media_id.localeCompare(b.media_id));
    }

    if (sql.includes("LIMIT ? OFFSET ?")) {
      const limit = Number(args[args.length - 2]);
      const offset = Number(args[args.length - 1]);
      rows = rows.slice(offset, offset + limit);
    }

    return rows;
  }

  function makeStmt(sql: string, args: unknown[] = []) {
    const stmt = {
      bind: (...nextArgs: unknown[]) => makeStmt(sql, nextArgs),
      first: async <T>(): Promise<T | null> => {
        if (sql.includes("SELECT COUNT(*) AS total FROM media_assets")) {
          const rows = filterMedia(sql, args);
          return { total: rows.length } as unknown as T;
        }
        if (sql.includes("FROM media_assets WHERE media_id = ?")) {
          const row = media.get(String(args[0])) ?? null;
          return row as unknown as T;
        }
        return null;
      },
      all: async <T>() => {
        if (sql.includes("FROM media_assets")) {
          return { results: filterMedia(sql, args) as unknown as T[], success: true, meta: {} };
        }
        for (const tableName of Object.keys(tables)) {
          if (sql.includes(`FROM ${tableName}`)) {
            const pkCol =
              tableName === "timeline_if_routes" || tableName === "power_system_categories"
                ? "slug"
                : "id";
            const checkDeleted = sql.includes("deleted_at IS NULL");
            const rows = tables[tableName]
              .filter((r) => !checkDeleted || r.deleted_at === null)
              .map((r) => ({ [pkCol]: r.key, data_json: r.data_json }));
            return { results: rows as unknown as T[], success: true, meta: {} };
          }
        }
        return { results: [] as T[], success: true, meta: {} };
      },
      run: async () => {
        if (sql.includes("INSERT INTO media_assets")) {
          const [
            media_id,
            format,
            width,
            height,
            dominant_color,
            has_alpha,
            full_size,
            thumb_size,
            full_blob,
            thumb_blob,
            credit_name,
            credit_url,
            source_label,
            source_url,
            source_type,
            permission_note,
            created_by,
          ] = args;
          media.set(String(media_id), {
            media_id: String(media_id),
            status: "pending",
            format: String(format),
            width: Number(width),
            height: Number(height),
            dominant_color: (dominant_color as string | null) ?? null,
            has_alpha: Number(has_alpha),
            full_size: Number(full_size),
            thumb_size: Number(thumb_size),
            full_blob: full_blob as ArrayBuffer | Uint8Array | null,
            thumb_blob: thumb_blob as ArrayBuffer | Uint8Array | null,
            credit_name: (credit_name as string | null) ?? null,
            credit_url: (credit_url as string | null) ?? null,
            source_label: (source_label as string | null) ?? null,
            source_url: (source_url as string | null) ?? null,
            source_type: String(source_type),
            permission_note: (permission_note as string | null) ?? null,
            created_at: now(),
            created_by: (created_by as string | null) ?? null,
            synced_at: null,
            removed_at: null,
            purged_at: null,
          });
          return { success: true, meta: { changes: 1 } };
        }

        const normSql = sql.replace(/\s+/g, " ").trim();
        if (normSql.includes("UPDATE media_assets SET status = 'synced'")) {
          const id = String(args[0]);
          const row = media.get(id);
          if (row && row.status === "pending") {
            row.status = "synced";
            row.synced_at = now();
            row.full_blob = null;
            row.thumb_blob = null;
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        }

        if (normSql.includes("UPDATE media_assets SET status = 'purged'")) {
          const id = String(args[0]);
          const row = media.get(id);
          if (row && row.status === "removed") {
            row.status = "purged";
            row.purged_at = now();
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        }

        if (normSql.includes("UPDATE media_assets SET status = 'removed'")) {
          const id = String(args[args.length - 1]);
          const row = media.get(id);
          if (row) {
            row.status = "removed";
            row.full_blob = null;
            row.thumb_blob = null;
            row.removed_at = now();
            if (normSql.includes("permission_note = ?")) {
              row.permission_note = (args[0] as string | null) ?? null;
            }
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        }

        if (normSql.includes("UPDATE media_assets SET")) {
          const id = String(args[args.length - 1]);
          const row = media.get(id);
          if (row) {
            const setClause = normSql.slice(normSql.indexOf("SET ") + 4, normSql.indexOf(" WHERE "));
            const assignments = setClause.split(",").map((s) => s.trim());
            let idx = 0;
            for (const assignment of assignments) {
              const col = assignment.split("=")[0].trim();
              if (assignment.includes("?")) {
                (row as unknown as Record<string, unknown>)[col] = args[idx++];
              }
            }
            return { success: true, meta: { changes: 1 } };
          }
          return { success: true, meta: { changes: 0 } };
        }

        for (const tableName of Object.keys(tables)) {
          if (sql.includes(`UPDATE ${tableName} SET data_json = ?`)) {
            const newJson = String(args[0]);
            const key = String(args[1]);
            const entry = tables[tableName].find((r) => r.key === key);
            if (entry) entry.data_json = newJson;
            return { success: true, meta: { changes: entry ? 1 : 0 } };
          }
        }

        if (sql.includes("INSERT INTO shard_versions")) {
          dirtyShards.add(String(args[0]));
          return { success: true, meta: { changes: 1 } };
        }

        if (sql.includes("INSERT INTO audit_log")) {
          auditLogs.push({
            adminId: String(args[0]),
            targetType: String(args[1]),
            targetId: String(args[2]),
            action: String(args[3]),
            beforeJson: (args[4] as string | null) ?? null,
            afterJson: (args[5] as string | null) ?? null,
          });
          return { success: true, meta: { changes: 1 } };
        }

        return { success: true, meta: { changes: 0 } };
      },
    };
    return stmt;
  }

  const db = {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => {
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    },
    exec: async () => ({ count: 0, duration: 0 }),
    dump: async () => new ArrayBuffer(0),
  } as unknown as D1Database;

  return { db, media, dirtyShards, auditLogs, tables };
}

async function runTests() {
  console.log("Running worker/src/media.test.ts...");

  // 1. detectImageFormat
  assert.equal(detectImageFormat(makeWebpBytes()), "webp");
  assert.equal(detectImageFormat(makeGifBytes("87a")), "gif");
  assert.equal(detectImageFormat(makeGifBytes("89a")), "gif");
  // PNG magic bytes
  assert.equal(
    detectImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])),
    null
  );
  // JPEG magic bytes
  assert.equal(
    detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])),
    null
  );
  // HTML disguised payload
  assert.equal(
    detectImageFormat(new TextEncoder().encode("<html><body>hi</body></html>")),
    null
  );
  // Truncated buffers
  assert.equal(detectImageFormat(new Uint8Array([0x52, 0x49, 0x46, 0x46])), null);
  assert.equal(detectImageFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39])), null);
  assert.equal(detectImageFormat(new Uint8Array(0)), null);
  console.log("✓ detectImageFormat passed");

  // 2. computeMediaId
  const sampleWebp = makeWebpBytes(32);
  const id1 = await computeMediaId(sampleWebp);
  const id2 = await computeMediaId(sampleWebp);
  assert.match(id1, /^[a-f0-9]{16}$/);
  assert.equal(id1, id2);
  const otherId = await computeMediaId(makeWebpBytes(33));
  assert.notEqual(id1, otherId);
  console.log("✓ computeMediaId passed");

  // 3. handleAdminMediaUpload validations, dedup, and 409 on removed/purged
  const store = createInMemoryMediaDb();
  const env = { DB: store.db } as unknown as Env;
  const owner = { id: "admin-1", username: "Yorna", role: "owner" as const };
  const editor = { id: "admin-2", username: "Otto", role: "editor" as const };
  const cors = { "Access-Control-Allow-Origin": "https://od-lagna.pages.dev" };
  const thumbWebp = makeWebpBytes(8);

  // Missing creditName key
  const missingCreditRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: { width: 800, height: 600, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(missingCreditRes.status, 400);

  // Empty string creditName
  const emptyCreditRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: { width: 800, height: 600, creditName: "   ", sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(emptyCreditRes.status, 400);

  // Missing sourceUrl key
  const missingSourceRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: { width: 800, height: 600, creditName: "Artist" },
    }),
    env,
    editor,
    cors
  );
  assert.equal(missingSourceRes.status, 400);

  // Unsafe javascript: URL
  const jsUrlRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: {
        width: 800,
        height: 600,
        creditName: "Artist",
        sourceUrl: "javascript:alert(1)",
      },
    }),
    env,
    editor,
    cors
  );
  assert.equal(jsUrlRes.status, 400);

  // Forged HTML bytes claiming WebP
  const forgedRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: new TextEncoder().encode("<html>not an image</html>"),
      thumb: thumbWebp,
      metadata: { width: 800, height: 600, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(forgedRes.status, 400);

  // Non-WebP thumb (GIF thumb must be rejected)
  const gifThumbRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: makeGifBytes("89a"),
      metadata: { width: 800, height: 600, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(gifThumbRes.status, 400);

  // Declared format mismatch with magic bytes
  const formatMismatchRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: makeGifBytes("89a"),
      thumb: thumbWebp,
      metadata: { format: "webp", width: 400, height: 400, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(formatMismatchRes.status, 400);

  // Oversized full (> 1.6 MB)
  const oversizedFullRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: makeWebpBytes(MEDIA_MAX_FULL_BYTES),
      thumb: thumbWebp,
      metadata: { width: 1200, height: 1200, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.ok(
    oversizedFullRes.status === 400 || oversizedFullRes.status === 413,
    `Expected 400 or 413 for oversized full, got ${oversizedFullRes.status}`
  );

  // Oversized thumb (> 250 KB)
  const oversizedThumbRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: makeWebpBytes(MEDIA_MAX_THUMB_BYTES),
      metadata: { width: 800, height: 600, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.ok(
    oversizedThumbRes.status === 400 || oversizedThumbRes.status === 413,
    `Expected 400 or 413 for oversized thumb, got ${oversizedThumbRes.status}`
  );

  // Oversized File.size rejected BEFORE calling arrayBuffer()
  const noBufferReq = {
    formData: async () => ({
      get: (key: string) => {
        if (key === "full") {
          return {
            size: MEDIA_MAX_FULL_BYTES + 1,
            arrayBuffer: async () => {
              throw new Error("arrayBuffer must not be called for oversized full File");
            },
          };
        }
        if (key === "thumb") {
          return {
            size: thumbWebp.length,
            arrayBuffer: async () => toBlobPart(thumbWebp),
          };
        }
        if (key === "metadata") {
          return JSON.stringify({ width: 1200, height: 1200, creditName: null, sourceUrl: null });
        }
        return null;
      },
    }),
  } as unknown as Request;
  const noBufferRes = await handleAdminMediaUpload(noBufferReq, env, editor, cors);
  assert.equal(noBufferRes.status, 413);

  // Valid WebP upload with explicit null attribution
  const okWebpRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: {
        format: "webp",
        width: 800,
        height: 600,
        dominantColor: "#112233",
        hasAlpha: true,
        creditName: null,
        sourceUrl: null,
        sourceType: "official-ln",
      },
    }),
    env,
    editor,
    cors
  );
  assert.equal(okWebpRes.status, 201);
  const okWebpJson = (await okWebpRes.json()) as {
    deduped: boolean;
    asset: { mediaId: string; status: string; format: string; hasAlpha: boolean; sourceType: string };
  };
  assert.equal(okWebpJson.deduped, false);
  assert.equal(okWebpJson.asset.mediaId, id1);
  assert.equal(okWebpJson.asset.status, "pending");
  assert.equal(okWebpJson.asset.format, "webp");
  assert.equal(okWebpJson.asset.hasAlpha, true);
  assert.equal(okWebpJson.asset.sourceType, "official-ln");
  assert.equal(store.auditLogs.length, 1);
  assert.equal(store.auditLogs[0].targetType, "media_asset");
  assert.equal(store.auditLogs[0].action, "create");

  // Re-uploading same pending bytes -> deduped: true
  const dedupPendingRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: {
        width: 800,
        height: 600,
        creditName: "Different Artist",
        sourceUrl: "https://example.com/art",
      },
    }),
    env,
    editor,
    cors
  );
  assert.equal(dedupPendingRes.status, 200);
  const dedupPendingJson = (await dedupPendingRes.json()) as { deduped: boolean; asset: { mediaId: string } };
  assert.equal(dedupPendingJson.deduped, true);
  assert.equal(dedupPendingJson.asset.mediaId, id1);
  assert.equal(store.media.size, 1);

  // Valid GIF upload
  const sampleGif = makeGifBytes("89a", 40);
  const gifId = await computeMediaId(sampleGif);
  const okGifRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleGif,
      thumb: thumbWebp,
      metadata: {
        format: "gif",
        width: 480,
        height: 270,
        creditName: "White Fox",
        sourceLabel: "Episode 15",
        sourceUrl: "https://example.com/ep15",
        sourceType: "official-anime",
      },
    }),
    env,
    editor,
    cors
  );
  assert.equal(okGifRes.status, 201);
  const okGifJson = (await okGifRes.json()) as { asset: { mediaId: string; format: string } };
  assert.equal(okGifJson.asset.mediaId, gifId);
  assert.equal(okGifJson.asset.format, "gif");

  // List filter test
  const listAll = await handleAdminMediaList(
    new URL("https://api.example.com/api/admin/media?limit=10&offset=0"),
    env,
    cors
  );
  assert.equal(listAll.status, 200);
  const listAllJson = (await listAll.json()) as { items: unknown[]; total: number };
  assert.equal(listAllJson.total, 2);
  assert.equal(listAllJson.items.length, 2);

  const listGif = await handleAdminMediaList(
    new URL("https://api.example.com/api/admin/media?format=gif&q=white"),
    env,
    cors
  );
  const listGifJson = (await listGif.json()) as { items: Array<{ mediaId: string }>; total: number };
  assert.equal(listGifJson.total, 1);
  assert.equal(listGifJson.items[0].mediaId, gifId);

  // Re-upload of removed / purged hash must return 409 Conflict
  const removedBytes = makeWebpBytes(77);
  const removedId = await computeMediaId(removedBytes);
  store.media.set(removedId, {
    media_id: removedId,
    status: "removed",
    format: "webp",
    width: 100,
    height: 100,
    dominant_color: null,
    has_alpha: 0,
    full_size: removedBytes.length,
    thumb_size: thumbWebp.length,
    full_blob: null,
    thumb_blob: null,
    credit_name: null,
    credit_url: null,
    source_label: null,
    source_url: null,
    source_type: "fanart",
    permission_note: "Artist requested takedown",
    created_at: "2026-12-25 00:00:00",
    created_by: "admin-1",
    synced_at: null,
    removed_at: "2026-12-25 00:01:00",
    purged_at: null,
  });
  const reuploadRemovedRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: removedBytes,
      thumb: thumbWebp,
      metadata: { width: 100, height: 100, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(reuploadRemovedRes.status, 409);

  // Also test purged hash -> 409 Conflict
  const purgedRow = store.media.get(removedId)!;
  purgedRow.status = "purged";
  purgedRow.purged_at = "2026-12-25 00:02:00";
  const reuploadPurgedRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: removedBytes,
      thumb: thumbWebp,
      metadata: { width: 100, height: 100, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(reuploadPurgedRes.status, 409);
  console.log("✓ handleAdminMediaUpload & handleAdminMediaList passed");

  // 4. handlePublicMediaRead
  assert.equal(await handlePublicMediaRead("/api/health", env, cors), null);
  const badPath = await handlePublicMediaRead("/api/media/thumb/not-hex.webp", env, cors);
  assert.equal(badPath?.status, 404);

  // Mismatched extension for GIF thumb
  const badGifThumbExt = await handlePublicMediaRead(`/api/media/thumb/${gifId}.gif`, env, cors);
  assert.equal(badGifThumbExt?.status, 404);
  const badGifFullExt = await handlePublicMediaRead(`/api/media/full/${gifId}.webp`, env, cors);
  assert.equal(badGifFullExt?.status, 404);
  const badWebpFullExt = await handlePublicMediaRead(`/api/media/full/${id1}.gif`, env, cors);
  assert.equal(badWebpFullExt?.status, 404);

  // Pending GIF full -> 200 image/gif
  const pendingGifFull = await handlePublicMediaRead(`/api/media/full/${gifId}.gif`, env, cors);
  assert.equal(pendingGifFull?.status, 200);
  assert.equal(pendingGifFull?.headers.get("Content-Type"), "image/gif");
  assert.equal(pendingGifFull?.headers.get("ETag"), `"${gifId}-full"`);
  assert.deepEqual(new Uint8Array(await pendingGifFull!.arrayBuffer()), sampleGif);

  // Pending GIF thumb -> 200 image/webp (also verify D1 number[] BLOB coercion)
  const gifRow = store.media.get(gifId)!;
  gifRow.thumb_blob = Array.from(thumbWebp);
  const pendingGifThumb = await handlePublicMediaRead(`/api/media/thumb/${gifId}.webp`, env, cors);
  assert.equal(pendingGifThumb?.status, 200);
  assert.equal(pendingGifThumb?.headers.get("Content-Type"), "image/webp");
  assert.deepEqual(new Uint8Array(await pendingGifThumb!.arrayBuffer()), thumbWebp);

  // Removed/purged -> 404
  const purgedRead = await handlePublicMediaRead(`/api/media/full/${removedId}.webp`, env, cors);
  assert.equal(purgedRead?.status, 404);

  // Synced redirect -> 302 to od-lagna-media.pages.dev
  const webpRow = store.media.get(id1)!;
  webpRow.status = "synced";
  webpRow.full_blob = null;
  webpRow.thumb_blob = null;
  const dedupSyncedRes = await handleAdminMediaUpload(
    buildUploadRequest({
      full: sampleWebp,
      thumb: thumbWebp,
      metadata: { width: 800, height: 600, creditName: null, sourceUrl: null },
    }),
    env,
    editor,
    cors
  );
  assert.equal(dedupSyncedRes.status, 200);
  assert.equal(((await dedupSyncedRes.json()) as { deduped: boolean }).deduped, true);

  const syncedRead = await handlePublicMediaRead(`/api/media/full/${id1}.webp`, env, cors);
  assert.equal(syncedRead?.status, 302);
  assert.equal(
    syncedRead?.headers.get("Location"),
    `https://od-lagna-media.pages.dev/v1/${id1}-full.webp`
  );
  console.log("✓ handlePublicMediaRead passed");

  // 5. propagateMediaAttribution across all 5 tables + preserving non-attribution fields
  const propStore = createInMemoryMediaDb();
  const targetId = id1;
  const otherMediaId = "abcdef0123456789";

  const makeManagedImg = (mid: string, extra: Record<string, unknown>) => ({
    mediaId: mid,
    format: "webp",
    width: 1000,
    height: 1200,
    dominantColor: "#223344",
    hasAlpha: true,
    creditName: "Old Artist",
    creditUrl: "https://old.example.com/artist",
    sourceLabel: "Old Source",
    sourceUrl: "https://old.example.com/post",
    sourceType: "fanart",
    ...extra,
  });

  propStore.tables.characters.push({
    key: "subaru",
    deleted_at: null,
    data_json: JSON.stringify({
      id: "subaru",
      images: [
        makeManagedImg(targetId, {
          arc: "arc-6",
          ifRoute: "if-gluttony",
          role: "portrait",
          focalPoint: { x: 0.4, y: 0.2 },
          alt: "Subaru Arc 6",
          caption: "Portrait caption",
          spoilerLabel: "Arc 6 Look",
        }),
        makeManagedImg(otherMediaId, { arc: "arc-1", role: "gallery" }),
      ],
    }),
  });

  propStore.tables.timeline_events.push({
    key: "evt-1",
    deleted_at: null,
    data_json: JSON.stringify({
      id: "evt-1",
      images: [
        makeManagedImg(targetId, {
          arc: "arc-4",
          role: "banner",
          focalPoint: { x: 0.5, y: 0.5 },
          alt: "Sanctuary event",
        }),
      ],
    }),
  });

  propStore.tables.timeline_if_routes.push({
    key: "if-pride",
    deleted_at: null,
    data_json: JSON.stringify({
      slug: "if-pride",
      images: [
        makeManagedImg(targetId, {
          arc: "if-pride",
          role: "banner",
          alt: "Pride IF cover",
        }),
      ],
      events: [
        {
          id: "if-evt-1",
          images: [
            makeManagedImg(targetId, {
              arc: "if-pride",
              role: "gallery",
              caption: "Nested IF event image",
            }),
          ],
        },
      ],
    }),
  });

  propStore.tables.power_system_categories.push({
    key: "magic",
    deleted_at: null,
    data_json: JSON.stringify({
      slug: "magic",
      images: [
        makeManagedImg(targetId, {
          arc: "general",
          role: "diagram",
          alt: "Magic diagram",
        }),
      ],
    }),
  });

  propStore.tables.power_system_entries.push({
    key: "shamac",
    deleted_at: null,
    data_json: JSON.stringify({
      id: "shamac",
      images: [
        makeManagedImg(targetId, {
          arc: "arc-1",
          role: "gallery",
          alt: "Shamac cast",
        }),
      ],
    }),
  });

  const propResult = await propagateMediaAttribution(propStore.db, targetId, {
    creditName: "New Artist",
    creditUrl: "https://new.example.com/artist",
    sourceLabel: "Pixiv",
    sourceUrl: "https://new.example.com/work/1",
    sourceType: "official-ln",
  });
  assert.equal(propResult.updatedEntities, 5);
  assert.deepEqual(
    [...propResult.dirtyShards].sort(),
    ["characters", "power-system", "timeline"]
  );
  assert.deepEqual(
    Array.from(propStore.dirtyShards).sort(),
    ["characters", "power-system", "timeline"]
  );

  // Check character preserved non-attribution fields and untouched sibling
  const charAfter = JSON.parse(propStore.tables.characters[0].data_json) as {
    images: Array<Record<string, unknown>>;
  };
  assert.equal(charAfter.images[0].creditName, "New Artist");
  assert.equal(charAfter.images[0].creditUrl, "https://new.example.com/artist");
  assert.equal(charAfter.images[0].sourceLabel, "Pixiv");
  assert.equal(charAfter.images[0].sourceUrl, "https://new.example.com/work/1");
  assert.equal(charAfter.images[0].sourceType, "official-ln");
  assert.equal(charAfter.images[0].arc, "arc-6");
  assert.equal(charAfter.images[0].ifRoute, "if-gluttony");
  assert.equal(charAfter.images[0].role, "portrait");
  assert.deepEqual(charAfter.images[0].focalPoint, { x: 0.4, y: 0.2 });
  assert.equal(charAfter.images[0].alt, "Subaru Arc 6");
  assert.equal(charAfter.images[0].caption, "Portrait caption");
  assert.equal(charAfter.images[0].spoilerLabel, "Arc 6 Look");
  assert.equal(charAfter.images[0].width, 1000);
  assert.equal(charAfter.images[0].height, 1200);
  assert.equal(charAfter.images[0].format, "webp");
  assert.equal(charAfter.images[0].dominantColor, "#223344");
  assert.equal(charAfter.images[0].hasAlpha, true);
  // Non-matching sibling untouched
  assert.equal(charAfter.images[1].creditName, "Old Artist");
  assert.equal(charAfter.images[1].sourceType, "fanart");

  // Check nested IF route event updated too
  const ifAfter = JSON.parse(propStore.tables.timeline_if_routes[0].data_json) as {
    images: Array<Record<string, unknown>>;
    events: Array<{ images: Array<Record<string, unknown>> }>;
  };
  assert.equal(ifAfter.images[0].creditName, "New Artist");
  assert.equal(ifAfter.events[0].images[0].creditName, "New Artist");
  assert.equal(ifAfter.events[0].images[0].caption, "Nested IF event image");

  // Check partial propagation marks only touched shard
  propStore.dirtyShards.clear();
  propStore.tables.characters[0].data_json = JSON.stringify({
    id: "subaru",
    images: [makeManagedImg("1111222233334444", { arc: "arc-2" })],
  });
  const partialProp = await propagateMediaAttribution(propStore.db, "1111222233334444", {
    creditName: null,
  });
  assert.equal(partialProp.updatedEntities, 1);
  assert.deepEqual(partialProp.dirtyShards, ["characters"]);
  assert.deepEqual(Array.from(propStore.dirtyShards), ["characters"]);
  console.log("✓ propagateMediaAttribution passed");

  // 6. handleAdminMediaPatch (RBAC, attribution update, takedown)
  propStore.media.set(targetId, {
    media_id: targetId,
    status: "pending",
    format: "webp",
    width: 1000,
    height: 1200,
    dominant_color: "#223344",
    has_alpha: 1,
    full_size: sampleWebp.length,
    thumb_size: thumbWebp.length,
    full_blob: toBlobPart(sampleWebp),
    thumb_blob: toBlobPart(thumbWebp),
    credit_name: "Old Artist",
    credit_url: null,
    source_label: null,
    source_url: null,
    source_type: "fanart",
    permission_note: null,
    created_at: "2026-12-25 00:00:00",
    created_by: "admin-1",
    synced_at: null,
    removed_at: null,
    purged_at: null,
  });
  const propEnv = { DB: propStore.db } as unknown as Env;

  // Editor rejected
  const editorPatchRes = await handleAdminMediaPatch(
    targetId,
    new Request(`https://api.example.com/api/admin/media/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creditName: "Nope" }),
    }),
    propEnv,
    editor,
    cors
  );
  assert.equal(editorPatchRes.status, 403);

  // Owner attribution update propagates
  const ownerPatchRes = await handleAdminMediaPatch(
    targetId,
    new Request(`https://api.example.com/api/admin/media/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creditName: "Updated Canonical", sourceUrl: "https://canon.example.com/1" }),
    }),
    propEnv,
    owner,
    cors
  );
  assert.equal(ownerPatchRes.status, 200);
  assert.equal(propStore.media.get(targetId)?.credit_name, "Updated Canonical");
  assert.equal(propStore.media.get(targetId)?.source_url, "https://canon.example.com/1");
  const evtAfterPatch = JSON.parse(propStore.tables.timeline_events[0].data_json) as {
    images: Array<Record<string, unknown>>;
  };
  assert.equal(evtAfterPatch.images[0].creditName, "Updated Canonical");
  assert.equal(evtAfterPatch.images[0].sourceUrl, "https://canon.example.com/1");

  // Owner takedown clears BLOBs and sets removed_at
  const takedownRes = await handleAdminMediaPatch(
    targetId,
    new Request(`https://api.example.com/api/admin/media/${targetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "removed", permissionNote: "DMCA" }),
    }),
    propEnv,
    owner,
    cors
  );
  assert.equal(takedownRes.status, 200);
  const removedRow = propStore.media.get(targetId)!;
  assert.equal(removedRow.status, "removed");
  assert.equal(removedRow.full_blob, null);
  assert.equal(removedRow.thumb_blob, null);
  assert.ok(removedRow.removed_at);
  assert.equal(removedRow.permission_note, "DMCA");
  assert.equal(propStore.auditLogs[propStore.auditLogs.length - 1].action, "delete");
  console.log("✓ handleAdminMediaPatch passed");

  // 7. handleMediaExportRoutes
  assert.equal(
    await handleMediaExportRoutes("/api/export/dirty", "GET", new Request("https://api.example.com/api/export/dirty"), env),
    null
  );

  // List pending (gifId is still pending in store)
  const pendingRes = await handleMediaExportRoutes(
    "/api/export/media/pending",
    "GET",
    new Request("https://api.example.com/api/export/media/pending"),
    env
  );
  assert.equal(pendingRes?.status, 200);
  const pendingJson = (await pendingRes!.json()) as {
    items: Array<{ mediaId: string; format: string; fullBlob?: unknown }>;
  };
  assert.equal(pendingJson.items.length, 1);
  assert.equal(pendingJson.items[0].mediaId, gifId);
  assert.equal(pendingJson.items[0].format, "gif");
  assert.equal(pendingJson.items[0].fullBlob, undefined);

  // Stream raw blob for pending GIF
  const blobRes = await handleMediaExportRoutes(
    `/api/export/media/blob/${gifId}/full`,
    "GET",
    new Request(`https://api.example.com/api/export/media/blob/${gifId}/full`),
    env
  );
  assert.equal(blobRes?.status, 200);
  assert.equal(blobRes?.headers.get("Content-Type"), "image/gif");
  assert.deepEqual(new Uint8Array(await blobRes!.arrayBuffer()), sampleGif);

  // mark-synced clears BLOBs
  const markSyncedRes = await handleMediaExportRoutes(
    "/api/export/media/mark-synced",
    "POST",
    new Request("https://api.example.com/api/export/media/mark-synced", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mediaIds: [gifId] }),
    }),
    env
  );
  assert.equal(markSyncedRes?.status, 200);
  const markSyncedJson = (await markSyncedRes!.json()) as { ok: boolean; updated: number };
  assert.equal(markSyncedJson.ok, true);
  assert.equal(markSyncedJson.updated, 1);
  const syncedGif = store.media.get(gifId)!;
  assert.equal(syncedGif.status, "synced");
  assert.equal(syncedGif.full_blob, null);
  assert.equal(syncedGif.thumb_blob, null);
  assert.ok(syncedGif.synced_at);

  // Removed list & mark-purged (using propStore which has targetId = 'removed')
  const removedListRes = await handleMediaExportRoutes(
    "/api/export/media/removed",
    "GET",
    new Request("https://api.example.com/api/export/media/removed"),
    propEnv
  );
  assert.equal(removedListRes?.status, 200);
  const removedListJson = (await removedListRes!.json()) as { items: Array<{ mediaId: string }> };
  assert.equal(removedListJson.items.length, 1);
  assert.equal(removedListJson.items[0].mediaId, targetId);

  const markPurgedRes = await handleMediaExportRoutes(
    "/api/export/media/mark-purged",
    "POST",
    new Request("https://api.example.com/api/export/media/mark-purged", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mediaIds: [targetId] }),
    }),
    propEnv
  );
  assert.equal(markPurgedRes?.status, 200);
  const purgedTarget = propStore.media.get(targetId)!;
  assert.equal(purgedTarget.status, "purged");
  assert.ok(purgedTarget.purged_at);
  console.log("✓ handleMediaExportRoutes passed");

  console.log("\n🎉 ALL MEDIA WORKER TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
