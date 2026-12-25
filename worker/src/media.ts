import { z } from "zod";
import {
  httpUrlSchema,
  MEDIA_SOURCE_TYPES,
  type MediaSourceType,
} from "../../lib/schema";
import { markShardDirty, recordAuditLog } from "./db";

export const MEDIA_MAX_FULL_BYTES = 1_600_000;
export const MEDIA_MAX_THUMB_BYTES = 250_000;
const MEDIA_CDN_BASE = "https://od-lagna-media.pages.dev";

const MEDIA_ID_RE = /^[a-f0-9]{16}$/;
const MEDIA_READ_PATH_RE = /^\/api\/media\/(full|thumb)\/([a-f0-9]{16})\.(webp|gif)$/;
const EXPORT_BLOB_PATH_RE = /^\/api\/export\/media\/blob\/([a-f0-9]{16})\/(full|thumb)$/;

const MEDIA_STATUSES = ["pending", "synced", "removed", "purged"] as const;
const MEDIA_FORMATS = ["webp", "gif"] as const;

const METADATA_COLS =
  "media_id, status, format, width, height, dominant_color, has_alpha, full_size, thumb_size, credit_name, credit_url, source_label, source_url, source_type, permission_note, created_at, created_by, synced_at, removed_at, purged_at";

const ATTRIBUTION_KEYS = [
  "creditName",
  "creditUrl",
  "sourceLabel",
  "sourceUrl",
  "sourceType",
] as const;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const uploadMetadataSchema = z.object({
  format: z.enum(MEDIA_FORMATS).optional(),
  width: z.number().int().positive("Width must be a positive integer"),
  height: z.number().int().positive("Height must be a positive integer"),
  dominantColor: z
    .string()
    .regex(HEX_COLOR_RE, "dominantColor must be a #rrggbb hex string")
    .nullable()
    .optional(),
  hasAlpha: z.boolean().optional().default(false),
  creditName: z
    .string()
    .trim()
    .min(1, "creditName cannot be empty; use null if unknown")
    .nullable(),
  creditUrl: httpUrlSchema.nullable().optional(),
  sourceLabel: z
    .string()
    .trim()
    .min(1, "sourceLabel cannot be empty; use null if unknown")
    .nullable()
    .optional(),
  sourceUrl: httpUrlSchema.nullable(),
  sourceType: z.enum(MEDIA_SOURCE_TYPES).optional().default("other"),
  permissionNote: z.string().trim().max(1000).nullable().optional(),
});

const patchMediaSchema = z.object({
  status: z.enum(["removed"]).optional(),
  creditName: z
    .string()
    .trim()
    .min(1, "creditName cannot be empty; use null if unknown")
    .nullable()
    .optional(),
  creditUrl: httpUrlSchema.nullable().optional(),
  sourceLabel: z
    .string()
    .trim()
    .min(1, "sourceLabel cannot be empty; use null if unknown")
    .nullable()
    .optional(),
  sourceUrl: httpUrlSchema.nullable().optional(),
  sourceType: z.enum(MEDIA_SOURCE_TYPES).optional(),
  permissionNote: z.string().trim().max(1000).nullable().optional(),
});

const markIdsSchema = z.object({
  mediaIds: z.array(z.string().regex(MEDIA_ID_RE, "Invalid mediaId")).max(500),
});

export interface AttributionFields {
  creditName?: string | null;
  creditUrl?: string | null;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  sourceType?: MediaSourceType;
}

export interface MediaAssetRecord {
  mediaId: string;
  status: string;
  format: "webp" | "gif";
  width: number;
  height: number;
  dominantColor: string | null;
  hasAlpha: boolean;
  fullSize: number;
  thumbSize: number;
  creditName: string | null;
  creditUrl: string | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  sourceType: string;
  permissionNote: string | null;
  createdAt: string;
  createdBy: string | null;
  syncedAt: string | null;
  removedAt: string | null;
  purgedAt: string | null;
}

interface MediaAssetRow {
  media_id: string;
  status: string;
  format: string;
  width: number;
  height: number;
  dominant_color: string | null;
  has_alpha: number;
  full_size: number;
  thumb_size: number;
  full_blob?: unknown;
  thumb_blob?: unknown;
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

function formatAssetRow(row: MediaAssetRow): MediaAssetRecord {
  return {
    mediaId: row.media_id,
    status: row.status,
    format: row.format === "gif" ? "gif" : "webp",
    width: row.width,
    height: row.height,
    dominantColor: row.dominant_color,
    hasAlpha: Boolean(row.has_alpha),
    fullSize: row.full_size,
    thumbSize: row.thumb_size,
    creditName: row.credit_name,
    creditUrl: row.credit_url,
    sourceLabel: row.source_label,
    sourceUrl: row.source_url,
    sourceType: row.source_type,
    permissionNote: row.permission_note,
    createdAt: row.created_at,
    createdBy: row.created_by,
    syncedAt: row.synced_at,
    removedAt: row.removed_at,
    purgedAt: row.purged_at,
  };
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function toUint8Array(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (Array.isArray(value)) {
    return Uint8Array.from(value);
  }
  return null;
}

function isBlobLike(value: unknown): value is Blob {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as Blob).arrayBuffer === "function"
  );
}

function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

function jsonWithCors(data: unknown, status: number, cors: HeadersInit): Response {
  const headers = new Headers(cors);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(data), { status, headers });
}

export function detectImageFormat(bytes: Uint8Array): "webp" | "gif" | null {
  // WebP: "RIFF" at 0..3 and "WEBP" at 8..11
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "webp";
  }

  // GIF: "GIF87a" or "GIF89a" at 0..5
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && // G
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x38 && // 8
    (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
    bytes[5] === 0x61 // a
  ) {
    return "gif";
  }

  return null;
}

export async function computeMediaId(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  const hashBytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 8; i++) {
    hex += hashBytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function handleAdminMediaUpload(
  request: Request,
  env: Env,
  admin: { id: string; username: string },
  cors: HeadersInit
): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonWithCors({ error: "Expected multipart/form-data payload" }, 400, cors);
  }

  const fullFile = form.get("full");
  const thumbFile = form.get("thumb");
  const rawMetadata = form.get("metadata");

  if (!isBlobLike(fullFile)) {
    return jsonWithCors({ error: "Missing 'full' image file" }, 400, cors);
  }
  if (!isBlobLike(thumbFile)) {
    return jsonWithCors({ error: "Missing 'thumb' image file" }, 400, cors);
  }
  if (typeof rawMetadata !== "string") {
    return jsonWithCors({ error: "Missing 'metadata' JSON field" }, 400, cors);
  }

  if (typeof fullFile.size === "number" && fullFile.size > MEDIA_MAX_FULL_BYTES) {
    return jsonWithCors(
      { error: `'full' image exceeds ${MEDIA_MAX_FULL_BYTES} byte limit` },
      413,
      cors
    );
  }
  if (typeof thumbFile.size === "number" && thumbFile.size > MEDIA_MAX_THUMB_BYTES) {
    return jsonWithCors(
      { error: `'thumb' image exceeds ${MEDIA_MAX_THUMB_BYTES} byte limit` },
      413,
      cors
    );
  }

  const fullBytes = new Uint8Array(await fullFile.arrayBuffer());
  const thumbBytes = new Uint8Array(await thumbFile.arrayBuffer());

  if (fullBytes.length === 0) {
    return jsonWithCors({ error: "'full' image is empty" }, 400, cors);
  }
  if (fullBytes.length > MEDIA_MAX_FULL_BYTES) {
    return jsonWithCors(
      { error: `'full' image exceeds ${MEDIA_MAX_FULL_BYTES} byte limit` },
      413,
      cors
    );
  }
  if (thumbBytes.length === 0) {
    return jsonWithCors({ error: "'thumb' image is empty" }, 400, cors);
  }
  if (thumbBytes.length > MEDIA_MAX_THUMB_BYTES) {
    return jsonWithCors(
      { error: `'thumb' image exceeds ${MEDIA_MAX_THUMB_BYTES} byte limit` },
      413,
      cors
    );
  }

  const detectedFullFormat = detectImageFormat(fullBytes);
  if (!detectedFullFormat) {
    return jsonWithCors(
      { error: "Invalid 'full' image bytes; expected WebP or GIF" },
      400,
      cors
    );
  }

  const detectedThumbFormat = detectImageFormat(thumbBytes);
  if (detectedThumbFormat !== "webp") {
    return jsonWithCors(
      { error: "Invalid 'thumb' image bytes; thumbnail must be WebP" },
      400,
      cors
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawMetadata);
  } catch {
    return jsonWithCors({ error: "Malformed 'metadata' JSON" }, 400, cors);
  }

  const metaResult = uploadMetadataSchema.safeParse(parsedRaw);
  if (!metaResult.success) {
    return jsonWithCors(
      {
        error: "Invalid media metadata",
        details: metaResult.error.issues,
      },
      400,
      cors
    );
  }

  const meta = metaResult.data;
  if (meta.format !== undefined && meta.format !== detectedFullFormat) {
    return jsonWithCors(
      {
        error: `Declared format '${meta.format}' does not match detected format '${detectedFullFormat}'`,
      },
      400,
      cors
    );
  }

  const mediaId = await computeMediaId(fullBytes);
  const existing = await env.DB.prepare(
    `SELECT ${METADATA_COLS} FROM media_assets WHERE media_id = ?`
  )
    .bind(mediaId)
    .first<MediaAssetRow>();

  if (existing) {
    if (existing.status === "removed" || existing.status === "purged") {
      return jsonWithCors(
        {
          error: "This media asset was previously removed and cannot be re-uploaded.",
          mediaId,
          status: existing.status,
        },
        409,
        cors
      );
    }
    return jsonWithCors(
      {
        deduped: true,
        asset: formatAssetRow(existing),
      },
      200,
      cors
    );
  }

  await env.DB.prepare(
    `INSERT INTO media_assets (
       media_id, status, format, width, height, dominant_color, has_alpha,
       full_size, thumb_size, full_blob, thumb_blob,
       credit_name, credit_url, source_label, source_url, source_type,
       permission_note, created_by
     ) VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      mediaId,
      detectedFullFormat,
      meta.width,
      meta.height,
      meta.dominantColor ?? null,
      meta.hasAlpha ? 1 : 0,
      fullBytes.length,
      thumbBytes.length,
      toArrayBuffer(fullBytes),
      toArrayBuffer(thumbBytes),
      meta.creditName,
      meta.creditUrl ?? null,
      meta.sourceLabel ?? null,
      meta.sourceUrl,
      meta.sourceType,
      meta.permissionNote ?? null,
      admin.id
    )
    .run();

  const created = await env.DB.prepare(
    `SELECT ${METADATA_COLS} FROM media_assets WHERE media_id = ?`
  )
    .bind(mediaId)
    .first<MediaAssetRow>();

  const asset: MediaAssetRecord = created
    ? formatAssetRow(created)
    : {
        mediaId,
        status: "pending",
        format: detectedFullFormat,
        width: meta.width,
        height: meta.height,
        dominantColor: meta.dominantColor ?? null,
        hasAlpha: meta.hasAlpha,
        fullSize: fullBytes.length,
        thumbSize: thumbBytes.length,
        creditName: meta.creditName,
        creditUrl: meta.creditUrl ?? null,
        sourceLabel: meta.sourceLabel ?? null,
        sourceUrl: meta.sourceUrl,
        sourceType: meta.sourceType,
        permissionNote: meta.permissionNote ?? null,
        createdAt: new Date().toISOString(),
        createdBy: admin.id,
        syncedAt: null,
        removedAt: null,
        purgedAt: null,
      };

  await recordAuditLog(env.DB, {
    adminId: admin.id,
    targetType: "media_asset",
    targetId: mediaId,
    action: "create",
    beforeObj: null,
    afterObj: asset,
  });

  return jsonWithCors({ deduped: false, asset }, 201, cors);
}

export async function handleAdminMediaList(
  url: URL,
  env: Env,
  cors: HeadersInit
): Promise<Response> {
  const status = url.searchParams.get("status")?.trim();
  const sourceType = url.searchParams.get("sourceType")?.trim();
  const format = url.searchParams.get("format")?.trim();
  const q = url.searchParams.get("q")?.trim();

  const rawLimit = Number.parseInt(url.searchParams.get("limit") ?? "40", 10);
  const rawOffset = Number.parseInt(url.searchParams.get("offset") ?? "0", 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 40;
  const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status) {
    if (!(MEDIA_STATUSES as readonly string[]).includes(status)) {
      return jsonWithCors({ error: `Invalid status filter: ${status}` }, 400, cors);
    }
    conditions.push("status = ?");
    params.push(status);
  }

  if (sourceType) {
    if (!(MEDIA_SOURCE_TYPES as readonly string[]).includes(sourceType)) {
      return jsonWithCors({ error: `Invalid sourceType filter: ${sourceType}` }, 400, cors);
    }
    conditions.push("source_type = ?");
    params.push(sourceType);
  }

  if (format) {
    if (!(MEDIA_FORMATS as readonly string[]).includes(format)) {
      return jsonWithCors({ error: `Invalid format filter: ${format}` }, 400, cors);
    }
    conditions.push("format = ?");
    params.push(format);
  }

  if (q) {
    const pattern = `%${escapeLike(q.toLowerCase())}%`;
    conditions.push(
      "(LOWER(COALESCE(credit_name, '')) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(source_label, '')) LIKE ? ESCAPE '\\' OR LOWER(media_id) LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRow = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM media_assets ${whereSql}`
  )
    .bind(...params)
    .first<{ total: number }>();

  const rows = await env.DB.prepare(
    `SELECT ${METADATA_COLS} FROM media_assets ${whereSql} ORDER BY created_at DESC, media_id ASC LIMIT ? OFFSET ?`
  )
    .bind(...params, limit, offset)
    .all<MediaAssetRow>();

  return jsonWithCors(
    {
      items: rows.results.map(formatAssetRow),
      total: countRow?.total ?? rows.results.length,
      limit,
      offset,
    },
    200,
    cors
  );
}

interface PropagationTableConfig {
  table: string;
  pkColumn: string;
  shardKey: string;
  hasDeletedAt: boolean;
  hasNestedEvents?: boolean;
}

const PROPAGATION_TABLES: readonly PropagationTableConfig[] = [
  { table: "characters", pkColumn: "id", shardKey: "characters", hasDeletedAt: true },
  { table: "timeline_events", pkColumn: "id", shardKey: "timeline", hasDeletedAt: true },
  {
    table: "timeline_if_routes",
    pkColumn: "slug",
    shardKey: "timeline",
    hasDeletedAt: true,
    hasNestedEvents: true,
  },
  {
    table: "power_system_categories",
    pkColumn: "slug",
    shardKey: "power-system",
    hasDeletedAt: false,
  },
  {
    table: "power_system_entries",
    pkColumn: "id",
    shardKey: "power-system",
    hasDeletedAt: true,
  },
];

function updateImagesArray(
  rawImages: unknown,
  mediaId: string,
  fields: AttributionFields
): boolean {
  if (!Array.isArray(rawImages)) return false;
  let changed = false;

  for (let i = 0; i < rawImages.length; i++) {
    const entry = rawImages[i];
    if (!entry || typeof entry !== "object") continue;
    const img = entry as Record<string, unknown>;
    if (img.mediaId !== mediaId) continue;

    let entryChanged = false;
    const next: Record<string, unknown> = { ...img };
    for (const key of ATTRIBUTION_KEYS) {
      if (Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined) {
        if (next[key] !== fields[key]) {
          next[key] = fields[key];
          entryChanged = true;
        }
      }
    }

    if (entryChanged) {
      rawImages[i] = next;
      changed = true;
    }
  }

  return changed;
}

export async function propagateMediaAttribution(
  db: D1Database,
  mediaId: string,
  fields: AttributionFields
): Promise<{ updatedEntities: number; dirtyShards: string[] }> {
  const hasAnyKey = ATTRIBUTION_KEYS.some(
    (key) => Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined
  );
  if (!hasAnyKey) {
    return { updatedEntities: 0, dirtyShards: [] };
  }

  let updatedEntities = 0;
  const dirtyShards = new Set<string>();

  for (const cfg of PROPAGATION_TABLES) {
    const whereClause = cfg.hasDeletedAt ? "WHERE deleted_at IS NULL" : "";
    const rows = await db
      .prepare(`SELECT ${cfg.pkColumn}, data_json FROM ${cfg.table} ${whereClause}`)
      .all<Record<string, unknown>>();

    for (const row of rows.results) {
      const pkValue = row[cfg.pkColumn];
      const rawJson = row.data_json;
      if (typeof pkValue !== "string" || typeof rawJson !== "string") continue;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (!parsed || typeof parsed !== "object") continue;

      let rowChanged = updateImagesArray(parsed.images, mediaId, fields);

      if (cfg.hasNestedEvents && Array.isArray(parsed.events)) {
        for (const evt of parsed.events) {
          if (evt && typeof evt === "object") {
            const evtChanged = updateImagesArray(
              (evt as Record<string, unknown>).images,
              mediaId,
              fields
            );
            if (evtChanged) rowChanged = true;
          }
        }
      }

      if (rowChanged) {
        await db
          .prepare(
            `UPDATE ${cfg.table} SET data_json = ?, updated_at = datetime('now') WHERE ${cfg.pkColumn} = ?`
          )
          .bind(JSON.stringify(parsed), pkValue)
          .run();
        updatedEntities++;
        dirtyShards.add(cfg.shardKey);
      }
    }
  }

  for (const shardKey of dirtyShards) {
    await markShardDirty(db, shardKey);
  }

  return { updatedEntities, dirtyShards: Array.from(dirtyShards) };
}

export async function handleAdminMediaPatch(
  mediaId: string,
  request: Request,
  env: Env,
  admin: { id: string; username: string; role: "owner" | "editor" },
  cors: HeadersInit
): Promise<Response> {
  if (admin.role !== "owner") {
    return jsonWithCors({ error: "Owner access required" }, 403, cors);
  }

  if (!MEDIA_ID_RE.test(mediaId)) {
    return jsonWithCors({ error: "Invalid mediaId" }, 400, cors);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonWithCors({ error: "Invalid JSON body" }, 400, cors);
  }

  const parsed = patchMediaSchema.safeParse(body);
  if (!parsed.success) {
    return jsonWithCors(
      { error: "Invalid media update payload", details: parsed.error.issues },
      400,
      cors
    );
  }

  const data = parsed.data;
  const existing = await env.DB.prepare(
    `SELECT ${METADATA_COLS} FROM media_assets WHERE media_id = ?`
  )
    .bind(mediaId)
    .first<MediaAssetRow>();

  if (!existing) {
    return jsonWithCors({ error: "Media asset not found" }, 404, cors);
  }

  const beforeAsset = formatAssetRow(existing);

  if (data.status === "removed") {
    if (existing.status === "removed" || existing.status === "purged") {
      return jsonWithCors(
        { ok: true, alreadyRemoved: true, asset: beforeAsset },
        200,
        cors
      );
    }

    if (data.permissionNote !== undefined) {
      await env.DB.prepare(
        `UPDATE media_assets
         SET status = 'removed', full_blob = NULL, thumb_blob = NULL,
             removed_at = datetime('now'), permission_note = ?
         WHERE media_id = ?`
      )
        .bind(data.permissionNote, mediaId)
        .run();
    } else {
      await env.DB.prepare(
        `UPDATE media_assets
         SET status = 'removed', full_blob = NULL, thumb_blob = NULL,
             removed_at = datetime('now')
         WHERE media_id = ?`
      )
        .bind(mediaId)
        .run();
    }

    const updated = await env.DB.prepare(
      `SELECT ${METADATA_COLS} FROM media_assets WHERE media_id = ?`
    )
      .bind(mediaId)
      .first<MediaAssetRow>();
    const afterAsset = updated ? formatAssetRow(updated) : { ...beforeAsset, status: "removed" };

    await recordAuditLog(env.DB, {
      adminId: admin.id,
      targetType: "media_asset",
      targetId: mediaId,
      action: "delete",
      beforeObj: beforeAsset,
      afterObj: afterAsset,
    });

    return jsonWithCors({ ok: true, asset: afterAsset }, 200, cors);
  }

  const setClauses: string[] = [];
  const params: unknown[] = [];
  const propagationFields: AttributionFields = {};

  if (Object.prototype.hasOwnProperty.call(body, "creditName") && data.creditName !== undefined) {
    setClauses.push("credit_name = ?");
    params.push(data.creditName);
    propagationFields.creditName = data.creditName;
  }
  if (Object.prototype.hasOwnProperty.call(body, "creditUrl") && data.creditUrl !== undefined) {
    setClauses.push("credit_url = ?");
    params.push(data.creditUrl);
    propagationFields.creditUrl = data.creditUrl;
  }
  if (
    Object.prototype.hasOwnProperty.call(body, "sourceLabel") &&
    data.sourceLabel !== undefined
  ) {
    setClauses.push("source_label = ?");
    params.push(data.sourceLabel);
    propagationFields.sourceLabel = data.sourceLabel;
  }
  if (Object.prototype.hasOwnProperty.call(body, "sourceUrl") && data.sourceUrl !== undefined) {
    setClauses.push("source_url = ?");
    params.push(data.sourceUrl);
    propagationFields.sourceUrl = data.sourceUrl;
  }
  if (Object.prototype.hasOwnProperty.call(body, "sourceType") && data.sourceType !== undefined) {
    setClauses.push("source_type = ?");
    params.push(data.sourceType);
    propagationFields.sourceType = data.sourceType;
  }
  if (
    Object.prototype.hasOwnProperty.call(body, "permissionNote") &&
    data.permissionNote !== undefined
  ) {
    setClauses.push("permission_note = ?");
    params.push(data.permissionNote);
  }

  if (setClauses.length === 0) {
    return jsonWithCors({ error: "No supported fields provided for update" }, 400, cors);
  }

  await env.DB.prepare(
    `UPDATE media_assets SET ${setClauses.join(", ")} WHERE media_id = ?`
  )
    .bind(...params, mediaId)
    .run();

  const propagation = await propagateMediaAttribution(env.DB, mediaId, propagationFields);

  const updated = await env.DB.prepare(
    `SELECT ${METADATA_COLS} FROM media_assets WHERE media_id = ?`
  )
    .bind(mediaId)
    .first<MediaAssetRow>();
  const afterAsset = updated ? formatAssetRow(updated) : beforeAsset;

  await recordAuditLog(env.DB, {
    adminId: admin.id,
    targetType: "media_asset",
    targetId: mediaId,
    action: "update",
    beforeObj: beforeAsset,
    afterObj: { ...afterAsset, propagation },
  });

  return jsonWithCors({ ok: true, asset: afterAsset, propagation }, 200, cors);
}

export async function handlePublicMediaRead(
  pathname: string,
  env: Env,
  cors: HeadersInit
): Promise<Response | null> {
  if (!pathname.startsWith("/api/media/")) return null;

  const match = pathname.match(MEDIA_READ_PATH_RE);
  if (!match) {
    return jsonWithCors({ error: "Not found" }, 404, cors);
  }

  const [, variant, mediaId, ext] = match;
  const row = await env.DB.prepare(
    "SELECT media_id, status, format, full_blob, thumb_blob FROM media_assets WHERE media_id = ?"
  )
    .bind(mediaId)
    .first<MediaAssetRow>();

  if (!row || row.status === "removed" || row.status === "purged") {
    return jsonWithCors({ error: "Not found" }, 404, cors);
  }

  const expectedExt = variant === "full" && row.format === "gif" ? "gif" : "webp";
  if (ext !== expectedExt) {
    return jsonWithCors({ error: "Not found" }, 404, cors);
  }

  if (row.status === "synced") {
    const cdnBase = MEDIA_CDN_BASE.replace(/\/+$/, "");
    const headers = new Headers(cors);
    headers.set("Location", `${cdnBase}/v1/${mediaId}-${variant}.${expectedExt}`);
    return new Response(null, { status: 302, headers });
  }

  const rawBlob = variant === "full" ? row.full_blob : row.thumb_blob;
  const bytes = toUint8Array(rawBlob);
  if (!bytes || bytes.length === 0) {
    return jsonWithCors({ error: "Not found" }, 404, cors);
  }

  const headers = new Headers(cors);
  headers.set("Content-Type", expectedExt === "gif" ? "image/gif" : "image/webp");
  headers.set("Cache-Control", "public, max-age=3600");
  headers.set("ETag", `"${mediaId}-${variant}"`);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(toArrayBuffer(bytes), { status: 200, headers });
}

export async function handleMediaExportRoutes(
  pathname: string,
  method: string,
  request: Request,
  env: Env
): Promise<Response | null> {
  if (!pathname.startsWith("/api/export/media/")) return null;

  if (pathname === "/api/export/media/pending" && method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT ${METADATA_COLS} FROM media_assets WHERE status = 'pending' ORDER BY created_at ASC, media_id ASC`
    ).all<MediaAssetRow>();
    return Response.json({ items: rows.results.map(formatAssetRow) });
  }

  const blobMatch = pathname.match(EXPORT_BLOB_PATH_RE);
  if (blobMatch && method === "GET") {
    const [, mediaId, variant] = blobMatch;
    const row = await env.DB.prepare(
      "SELECT status, format, full_blob, thumb_blob FROM media_assets WHERE media_id = ?"
    )
      .bind(mediaId)
      .first<MediaAssetRow>();

    if (!row || row.status !== "pending") {
      return Response.json({ error: "Pending media blob not found" }, { status: 404 });
    }

    const bytes = toUint8Array(variant === "full" ? row.full_blob : row.thumb_blob);
    if (!bytes || bytes.length === 0) {
      return Response.json({ error: "Media blob is empty or cleared" }, { status: 404 });
    }

    const ext = variant === "full" && row.format === "gif" ? "gif" : "webp";
    return new Response(toArrayBuffer(bytes), {
      status: 200,
      headers: {
        "Content-Type": ext === "gif" ? "image/gif" : "image/webp",
        "X-Media-Format": row.format,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (pathname === "/api/export/media/mark-synced" && method === "POST") {
    const body = await request.json().catch(() => null);
    const parsed = markIdsSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Expected { mediaIds: string[] }", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const mediaIds = parsed.data.mediaIds;
    if (mediaIds.length === 0) {
      return Response.json({ ok: true, updated: 0 });
    }

    const stmts = mediaIds.map((id) =>
      env.DB.prepare(
        `UPDATE media_assets
         SET status = 'synced', synced_at = datetime('now'),
             full_blob = NULL, thumb_blob = NULL
         WHERE media_id = ? AND status = 'pending'`
      ).bind(id)
    );
    const results = await env.DB.batch(stmts);
    const updated = results.reduce((sum, res) => sum + (res.meta?.changes ?? 0), 0);
    return Response.json({ ok: true, updated });
  }

  if (pathname === "/api/export/media/removed" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT media_id, format, removed_at FROM media_assets WHERE status = 'removed' ORDER BY removed_at ASC, media_id ASC"
    ).all<{ media_id: string; format: string; removed_at: string | null }>();
    return Response.json({
      items: rows.results.map((r) => ({
        mediaId: r.media_id,
        format: r.format === "gif" ? "gif" : "webp",
        removedAt: r.removed_at,
      })),
    });
  }

  if (pathname === "/api/export/media/mark-purged" && method === "POST") {
    const body = await request.json().catch(() => null);
    const parsed = markIdsSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { error: "Expected { mediaIds: string[] }", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const mediaIds = parsed.data.mediaIds;
    if (mediaIds.length === 0) {
      return Response.json({ ok: true, updated: 0 });
    }

    const stmts = mediaIds.map((id) =>
      env.DB.prepare(
        `UPDATE media_assets
         SET status = 'purged', purged_at = datetime('now')
         WHERE media_id = ? AND status = 'removed'`
      ).bind(id)
    );
    const results = await env.DB.batch(stmts);
    const updated = results.reduce((sum, res) => sum + (res.meta?.changes ?? 0), 0);
    return Response.json({ ok: true, updated });
  }

  return Response.json({ error: "Not found" }, { status: 404 });
}
