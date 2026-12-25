import {
  animeCatalogEntrySchema,
  characterSchema,
  contributorSchema,
  episodeCommentarySchema,
  getEntrySources,
  qnaEntrySchema,
  readingGuideSchema,
  timelineEraSchema,
  timelineEventSchema,
  timelineIfRouteSchema,
  triviaEntrySchema,
  twitterShortStorySchema,
} from "../../lib/schema";
import {
  characterStarSchema,
  constellationSchema,
  starSchema,
} from "../../lib/constellation-schema";
import {
  isPowerSystemCategorySlug,
  POWER_SYSTEM_CATEGORY_MAP,
  powerSystemCategorySchema,
  powerSystemEntrySchema,
} from "../../lib/power-system-schema";
import { validateRelationshipRefs } from "../../lib/relationship-utils";
import { z } from "zod";
import {
  findDuplicates,
  findTriviaDuplicates,
  normalizeQuestion,
  normalizeTriviaId,
  parseQuickPaste,
  parseTriviaQuickPaste,
  suggestAnimeTags,
  suggestTags,
} from "../../tools/admin/utils";
import {
  clearLoginAttempts,
  extractSessionToken,
  hashPassword,
  isLoginLocked,
  randomHex,
  recordLoginFailure,
  requireAdmin,
  SESSION_COOKIE,
  SESSION_TTL_HOURS,
  sha256Hex,
  verifyPassword,
  verifyTurnstile,
} from "./auth";
import {
  deleteArchiveFts,
  getAdminConfigs,
  markShardDirty,
  mergeTagRegistries,
  nextQnaId,
  nextTriviaId,
  recordAuditLog,
  sanitizeFtsQuery,
  upsertArchiveFts,
} from "./db";
import { handleExportRoutes } from "./export";
import {
  handleAdminMediaList,
  handleAdminMediaPatch,
  handleAdminMediaUpload,
  handlePublicMediaRead,
} from "./media";

function getAllowedOrigins(env: Env): Set<string> {
  return new Set<string>([
    env.ALLOWED_ORIGIN,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "tauri://localhost",
    "http://tauri.localhost",
  ]);
}

const CROSS_ORIGIN_BEARER_ORIGINS = new Set<string>([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "tauri://localhost",
  "http://tauri.localhost",
]);

function isCrossOriginRequest(request: Request): boolean {
  const origin = request.headers.get("Origin") || "";
  return CROSS_ORIGIN_BEARER_ORIGINS.has(origin);
}

function getCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin") || "";
  const allowed = getAllowedOrigins(env);
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Credentials": "true",
  };
  if (allowed.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function isAllowedMutationOrigin(request: Request, env: Env): boolean {
  // Non-cookie bearer requests already require an explicit Authorization header.
  const hasAuthHeader = Boolean(request.headers.get("Authorization")?.startsWith("Bearer "));
  if (hasAuthHeader && isCrossOriginRequest(request)) return true;

  const allowed = getAllowedOrigins(env);
  const origin = request.headers.get("Origin");
  if (origin) return allowed.has(origin);

  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  // Reject cookie-authenticated state mutations missing both Origin and Referer.
  return hasAuthHeader;
}

function jsonWithHeaders(
  data: unknown,
  status: number,
  cors: Record<string, string>,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(data, {
    status,
    headers: {
      ...cors,
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function qnaShardKey(arc: string): string {
  return `qna-${arc.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

function rowToQna(r: Record<string, unknown>) {
  return {
    id: r.id as string,
    question: r.question as string,
    answer: r.answer as string,
    characters: JSON.parse((r.characters_json as string) || "[]"),
    topics: JSON.parse((r.topics_json as string) || "[]"),
    arc: r.arc as string,
    sources: JSON.parse((r.sources_json as string) || "[]"),
    verified: Boolean(r.verified),
    ...(r.date_str ? { dateTime: r.date_str as string } : {}),
    ...(r.importance !== null && r.importance !== undefined
      ? { importance: Number(r.importance) }
      : {}),
  };
}

const supplementSchema = z.object({
  id: z.string().min(1, "Supplement ID is required"),
  title: z.string().min(1, "Supplement title is required"),
  content: z.string().min(1, "Supplement content is required"),
  source: z.object({
    type: z.enum(["url", "text"]),
    value: z.string().optional(),
  }),
  date: z.string().optional(),
});

const storyConfigSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1, "Story name is required"),
  divergesFrom: z.string().nullable().optional(),
  timeline: z.string().nullable().optional(),
  type: z.enum(["if", "side-story"]).optional(),
  description: z.string().optional(),
  datePublished: z.string().optional(),
});

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function rowToTrivia(r: Record<string, unknown>) {
  return {
    id: r.id as string,
    ...(r.title ? { title: r.title as string } : {}),
    text: r.text as string,
    characters: JSON.parse((r.characters_json as string) || "[]"),
    topics: JSON.parse((r.topics_json as string) || "[]"),
    arc: r.arc as string,
    sources: JSON.parse((r.sources_json as string) || "[]"),
    verified: Boolean(r.verified),
    ...(r.date_str ? { dateTime: r.date_str as string } : {}),
    ...(r.importance !== null && r.importance !== undefined
      ? { importance: Number(r.importance) }
      : {}),
  };
}

async function getConfigRegistries(db: D1Database) {
  return getAdminConfigs(db);
}

async function getValidArcSet(db: D1Database): Promise<Set<string>> {
  const configs = await getAdminConfigs(db);
  return new Set([
    "general",
    ...configs.arcs.map((a) => a.slug),
    ...configs.ifRoutes.map((r) => r.slug),
  ]);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const cors = getCorsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method;

    try {
      // Export endpoints (GitHub Action Direct Upload sync)
      const exportRes = await handleExportRoutes(pathname, method, request, env);
      if (exportRes) {
        const headers = new Headers(exportRes.headers);
        Object.entries(cors).forEach(([k, v]) => headers.set(k, v));
        headers.set("Cache-Control", "no-store");
        return new Response(exportRes.body, { status: exportRes.status, headers });
      }

      // Public Health & Config
      if (pathname === "/api/health" && method === "GET") {
        return jsonWithHeaders({ ok: true, ts: new Date().toISOString() }, 200, cors);
      }

      if (pathname === "/api/config" && method === "GET") {
        const configs = await getAdminConfigs(env.DB);
        return jsonWithHeaders(configs, 200, cors);
      }

      // Public Media Asset Read (serves pending D1 blobs or redirects synced to Pages CDN)
      if (method === "GET" && pathname.startsWith("/api/media/")) {
        const mediaRes = await handlePublicMediaRead(pathname, env, cors);
        if (mediaRes) return mediaRes;
      }

      // Public FTS5 Search
      if (pathname === "/api/search" && method === "GET") {
        const q = url.searchParams.get("q") || "";
        const arc = url.searchParams.get("arc") || "";
        const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get("limit") || "25", 10) || 25));
        const fts = sanitizeFtsQuery(q);
        if (!fts) {
          return jsonWithHeaders({ results: [] }, 200, cors);
        }
        const sql = arc
          ? "SELECT entry_type, id, arc, title, snippet(archive_fts, 4, '<mark>', '</mark>', '...', 24) AS snippet, characters, topics FROM archive_fts WHERE archive_fts MATCH ? AND arc = ? LIMIT ?"
          : "SELECT entry_type, id, arc, title, snippet(archive_fts, 4, '<mark>', '</mark>', '...', 24) AS snippet, characters, topics FROM archive_fts WHERE archive_fts MATCH ? LIMIT ?";

        const rows = arc
          ? await env.DB.prepare(sql).bind(fts, arc, limit).all()
          : await env.DB.prepare(sql).bind(fts, limit).all();

        return jsonWithHeaders({ results: rows.results }, 200, cors);
      }

      // Public Recent Edits Overlay (instant reflection between Direct Upload batches; 7-day safety window)
      if (pathname === "/api/recent-edits" && method === "GET") {
        const since = url.searchParams.get("since") || new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
        const [
          qnas,
          trivia,
          timeline,
          episodes,
          characters,
          twitterStories,
          supplements,
          stories,
          timelineEras,
          timelineIfRoutes,
          constellationRows,
          contributorsRow,
          powerSystemCatRows,
          powerSystemEntryRows,
          pendingMediaRows,
          removedMediaRows,
        ] = await Promise.all([
          env.DB.prepare("SELECT * FROM qna_entries WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 100")
            .bind(since)
            .all<Record<string, unknown>>(),
          env.DB.prepare("SELECT * FROM trivia_entries WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 50")
            .bind(since)
            .all<Record<string, unknown>>(),
          env.DB.prepare("SELECT id, deleted_at, data_json, updated_at FROM timeline_events WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 50")
            .bind(since)
            .all<{ id: string; deleted_at: string | null; data_json: string; updated_at: string }>(),
          env.DB.prepare("SELECT id, season_id, deleted_at, data_json, updated_at FROM anime_episodes WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 20")
            .bind(since)
            .all<{ id: string; season_id: string; deleted_at: string | null; data_json: string; updated_at: string }>(),
          env.DB.prepare("SELECT id, deleted_at, data_json FROM characters WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 50")
            .bind(since)
            .all<{ id: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT id, deleted_at, data_json FROM twitter_short_stories WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 50")
            .bind(since)
            .all<{ id: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT id, story_slug, deleted_at, data_json FROM supplements WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 50")
            .bind(since)
            .all<{ id: string; story_slug: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT slug, deleted_at, data_json FROM stories WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 30")
            .bind(since)
            .all<{ slug: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT id, deleted_at, data_json FROM timeline_eras WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 20")
            .bind(since)
            .all<{ id: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT slug, deleted_at, data_json FROM timeline_if_routes WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 20")
            .bind(since)
            .all<{ slug: string; deleted_at: string | null; data_json: string }>(),
          env.DB.prepare("SELECT key, data_json FROM constellation_data WHERE updated_at >= ?")
            .bind(since)
            .all<{ key: string; data_json: string }>(),
          env.DB.prepare("SELECT value_json FROM config_kv WHERE key = 'contributors' AND updated_at >= ?")
            .bind(since)
            .first<{ value_json: string }>(),
          env.DB.prepare("SELECT data_json FROM power_system_categories WHERE updated_at >= ? ORDER BY sort_order ASC")
            .bind(since)
            .all<{ data_json: string }>()
            .catch(() => ({ results: [] as Array<{ data_json: string }> })),
          env.DB.prepare("SELECT id, deleted_at, data_json FROM power_system_entries WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 100")
            .bind(since)
            .all<{ id: string; deleted_at: string | null; data_json: string }>()
            .catch(() => ({ results: [] as Array<{ id: string; deleted_at: string | null; data_json: string }> })),
          env.DB.prepare("SELECT media_id FROM media_assets WHERE status = 'pending'")
            .all<{ media_id: string }>()
            .catch(() => ({ results: [] as Array<{ media_id: string }> })),
          env.DB.prepare("SELECT media_id FROM media_assets WHERE status IN ('removed', 'purged')")
            .all<{ media_id: string }>()
            .catch(() => ({ results: [] as Array<{ media_id: string }> })),
        ]);

        const constellationData: Record<string, unknown> = {};
        for (const r of constellationRows.results) {
          if (r.key === "character-stars") constellationData.characterStars = JSON.parse(r.data_json);
          else constellationData[r.key] = JSON.parse(r.data_json);
        }

        return jsonWithHeaders(
          {
            since,
            qnas: qnas.results.map((r) => ({
              deleted: Boolean(r.deleted_at),
              entry: rowToQna(r),
            })),
            trivia: trivia.results.map((r) => ({
              deleted: Boolean(r.deleted_at),
              entry: rowToTrivia(r),
            })),
            timelineEvents: timeline.results.map((r) => ({
              id: r.id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            animeEpisodes: episodes.results.map((r) => ({
              id: r.id,
              seasonId: r.season_id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            characters: characters.results.map((r) => ({
              id: r.id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            twitterStories: twitterStories.results.map((r) => ({
              id: r.id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            supplements: supplements.results.map((r) => ({
              id: r.id,
              storySlug: r.story_slug,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            stories: stories.results.map((r) => ({
              slug: r.slug,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            timelineEras: timelineEras.results.map((r) => ({
              id: r.id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            timelineIfRoutes: timelineIfRoutes.results.map((r) => ({
              slug: r.slug,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            ...(contributorsRow ? { contributors: JSON.parse(contributorsRow.value_json) } : {}),
            constellationData,
            powerSystemCategories: powerSystemCatRows.results.map((r) => JSON.parse(r.data_json)),
            powerSystemEntries: powerSystemEntryRows.results.map((r) => ({
              id: r.id,
              deleted: Boolean(r.deleted_at),
              entry: JSON.parse(r.data_json),
            })),
            pendingMediaIds: pendingMediaRows.results.map((r) => r.media_id),
            removedMediaIds: removedMediaRows.results.map((r) => r.media_id),
          },
          200,
          cors,
          { "Cache-Control": "public, max-age=5" }
        );
      }

      // Admin Login
      if (pathname === "/api/admin/login" && method === "POST") {
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const body = (await request.json().catch(() => ({}))) as {
          username?: string;
          password?: string;
          turnstileToken?: string;
        };

        const username = (body.username || "").trim().toLowerCase();
        const password = body.password || "";
        if (!username || !password) {
          return jsonWithHeaders({ error: "Username and password required" }, 400, cors);
        }

        const isLocalDev = url.hostname === "127.0.0.1" || url.hostname === "localhost";
        const expectedHostnames = new Set<string>();
        try {
          expectedHostnames.add(new URL(env.ALLOWED_ORIGIN).hostname);
        } catch {}
        if (isLocalDev) {
          expectedHostnames.add("localhost");
          expectedHostnames.add("127.0.0.1");
        }

        const turnstileCheck = await verifyTurnstile({
          token: body.turnstileToken,
          ip,
          secret: env.TURNSTILE_SECRET,
          isLocalDev,
          expectedHostnames,
          expectedAction: "admin_login",
        });
        if (!turnstileCheck.ok) {
          if (turnstileCheck.misconfigured) {
            return jsonWithHeaders(
              { error: "Admin login unavailable: TURNSTILE_SECRET is not configured" },
              503,
              cors
            );
          }
          return jsonWithHeaders({ error: "Verification check failed" }, 403, cors);
        }

        const ipKey = `ip:${ip}`;
        const userKey = `user:${username}`;
        if ((await isLoginLocked(env.DB, ipKey)) || (await isLoginLocked(env.DB, userKey))) {
          return jsonWithHeaders({ error: "Too many failed attempts. Try again in 15 minutes." }, 429, cors);
        }

        const adminRow = await env.DB.prepare(
          "SELECT id, username, display_name, password_hash, salt, role, active FROM admins WHERE LOWER(username) = ?"
        )
          .bind(username)
          .first<{
            id: string;
            username: string;
            display_name: string;
            password_hash: string;
            salt: string;
            role: "owner" | "editor";
            active: number;
          }>();

        const valid =
          adminRow &&
          adminRow.active === 1 &&
          (await verifyPassword(password, adminRow.salt, adminRow.password_hash, env.AUTH_PEPPER));

        if (!valid || !adminRow) {
          await Promise.all([
            recordLoginFailure(env.DB, ipKey),
            recordLoginFailure(env.DB, userKey),
          ]);
          console.log(JSON.stringify({ event: "admin_login_failed", username, ip }));
          return jsonWithHeaders({ error: "Invalid credentials" }, 401, cors);
        }

        await Promise.all([
          clearLoginAttempts(env.DB, ipKey),
          clearLoginAttempts(env.DB, userKey),
        ]);

        const token = randomHex(32);
        const tokenHash = await sha256Hex(token);
        const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000).toISOString();

        await env.DB.prepare(
          "INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)"
        )
          .bind(tokenHash, adminRow.id, expiresAt)
          .run();

        // Purge expired sessions lazily without blocking login response
        ctx.waitUntil(
          env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at <= datetime('now')").run()
        );

        console.log(JSON.stringify({ event: "admin_login_success", adminId: adminRow.id }));

        const secureFlag = url.protocol === "https:" ? "; Secure" : "";
        const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=${SESSION_TTL_HOURS * 3600}`;
        const responsePayload: Record<string, unknown> = {
          admin: {
            id: adminRow.id,
            username: adminRow.username,
            displayName: adminRow.display_name,
            role: adminRow.role,
          },
          expiresAt,
        };
        // Only issue a bearer token to cross-origin local dev or native Tauri desktop clients.
        if (isCrossOriginRequest(request)) {
          responsePayload.token = token;
        }
        return jsonWithHeaders(
          responsePayload,
          200,
          cors,
          { "Set-Cookie": cookie }
        );
      }

      if (pathname === "/api/admin/logout" && method === "POST") {
        const token = extractSessionToken(request);
        if (token) {
          const hash = await sha256Hex(token);
          await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(hash).run();
        }
        const secureFlag = url.protocol === "https:" ? "; Secure" : "";
        return jsonWithHeaders({ ok: true }, 200, cors, {
          "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly${secureFlag}; SameSite=Lax; Max-Age=0`,
        });
      }

      // All routes below require an authenticated admin
      if (!pathname.startsWith("/api/admin/")) {
        return jsonWithHeaders({ error: "Not found" }, 404, cors);
      }

      const admin = await requireAdmin(request, env.DB);
      if (!admin) {
        return jsonWithHeaders({ error: "Unauthorized" }, 401, cors);
      }

      if (method !== "GET" && method !== "HEAD" && !isAllowedMutationOrigin(request, env)) {
        return jsonWithHeaders({ error: "Forbidden origin" }, 403, cors);
      }

      if (pathname === "/api/admin/me" && method === "GET") {
        return jsonWithHeaders({ admin }, 200, cors);
      }

      if (pathname === "/api/admin/change-password" && method === "POST") {
        const body = (await request.json().catch(() => ({}))) as {
          currentPassword?: string;
          newPassword?: string;
        };
        const currentPassword = body.currentPassword || "";
        const newPassword = body.newPassword || "";

        if (!currentPassword || !newPassword) {
          return jsonWithHeaders({ error: "Current and new password are required" }, 400, cors);
        }
        if (newPassword.length < 10 || newPassword.length > 128) {
          return jsonWithHeaders({ error: "New password must be 10-128 characters" }, 400, cors);
        }
        if (newPassword === currentPassword) {
          return jsonWithHeaders({ error: "New password must differ from current password" }, 400, cors);
        }

        const credRow = await env.DB.prepare(
          "SELECT password_hash, salt FROM admins WHERE id = ? AND active = 1"
        )
          .bind(admin.id)
          .first<{ password_hash: string; salt: string }>();

        if (
          !credRow ||
          !(await verifyPassword(currentPassword, credRow.salt, credRow.password_hash, env.AUTH_PEPPER))
        ) {
          return jsonWithHeaders({ error: "Current password is incorrect" }, 401, cors);
        }

        const newSalt = randomHex(16);
        const newHash = await hashPassword(newPassword, newSalt, env.AUTH_PEPPER);
        const currentToken = extractSessionToken(request);
        const currentTokenHash = currentToken ? await sha256Hex(currentToken) : "";

        await env.DB.prepare("UPDATE admins SET password_hash = ?, salt = ? WHERE id = ?")
          .bind(newHash, newSalt, admin.id)
          .run();

        await env.DB.prepare("DELETE FROM admin_sessions WHERE admin_id = ? AND token_hash != ?")
          .bind(admin.id, currentTokenHash)
          .run();

        await recordAuditLog(env.DB, {
          adminId: admin.id,
          targetType: "admin",
          targetId: admin.id,
          action: "update",
          beforeObj: null,
          afterObj: { username: admin.username, passwordRotated: true },
        });

        return jsonWithHeaders({ ok: true }, 200, cors);
      }

      // --- Q&A Admin Endpoints ---
      if (pathname === "/api/admin/qna/next-id" && method === "GET") {
        const nextId = await nextQnaId(env.DB);
        return jsonWithHeaders({ nextId }, 200, cors);
      }

      if (pathname === "/api/admin/qna" && method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT id, question, arc, verified, date_str, characters_json, topics_json, importance FROM qna_entries WHERE deleted_at IS NULL ORDER BY id ASC"
        ).all<Record<string, unknown>>();
        return jsonWithHeaders(
          rows.results.map((r) => ({
            id: r.id,
            question: r.question,
            arc: r.arc,
            verified: Boolean(r.verified),
            dateTime: r.date_str || undefined,
            characters: JSON.parse((r.characters_json as string) || "[]"),
            topics: JSON.parse((r.topics_json as string) || "[]"),
            importance: r.importance ?? undefined,
          })),
          200,
          cors
        );
      }

      if (pathname === "/api/admin/qna/check-duplicate" && method === "POST") {
        const { question, currentId } = (await request.json().catch(() => ({}))) as {
          question?: string;
          currentId?: string;
        };
        const rows = await env.DB.prepare(
          "SELECT id, question, arc, verified, date_str FROM qna_entries WHERE deleted_at IS NULL"
        ).all<{ id: string; question: string; arc: string; verified: number; date_str: string | null }>();
        const entries = rows.results.map((r) => ({
          id: r.id,
          question: r.question,
          arc: r.arc,
          verified: Boolean(r.verified),
          dateTime: r.date_str || undefined,
        }));
        const dup = findDuplicates(question || "", entries, currentId || null);
        return jsonWithHeaders(dup, 200, cors);
      }

      if (pathname === "/api/admin/qna/parse-quick-paste" && method === "POST") {
        const { rawText } = (await request.json().catch(() => ({}))) as { rawText?: string };
        const configs = await getAdminConfigs(env.DB);
        return jsonWithHeaders({ success: true, parsed: parseQuickPaste(rawText || "", configs) }, 200, cors);
      }

      if (pathname === "/api/admin/qna/suggest-tags" && method === "POST") {
        const { question, answer } = (await request.json().catch(() => ({}))) as {
          question?: string;
          answer?: string;
        };
        const configs = await getAdminConfigs(env.DB);
        const text = `${question || ""} ${answer || ""}`;
        return jsonWithHeaders(
          {
            characters: suggestTags(text, configs.characters),
            topics: suggestTags(text, configs.topics),
          },
          200,
          cors
        );
      }

      if (pathname === "/api/admin/qna" && method === "POST") {
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        if (!parsed.id) parsed.id = await nextQnaId(env.DB);

        const validated = qnaEntrySchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const data = validated.data;
        const importance =
          typeof parsed.importance === "number" && parsed.importance >= 1 && parsed.importance <= 10
            ? Math.round(parsed.importance)
            : null;

        const configs = await getAdminConfigs(env.DB);
        const validArcs = new Set(["general", ...configs.arcs.map((a) => a.slug), ...configs.ifRoutes.map((r) => r.slug)]);
        if (!validArcs.has(data.arc)) {
          return jsonWithHeaders({ error: `Invalid arc "${data.arc}"` }, 400, cors);
        }

        const existingRows = await env.DB.prepare(
          "SELECT id, question, arc, verified, date_str FROM qna_entries WHERE deleted_at IS NULL"
        ).all<{ id: string; question: string; arc: string; verified: number; date_str: string | null }>();
        const dup = findDuplicates(
          data.question,
          existingRows.results.map((r) => ({
            id: r.id,
            question: r.question,
            arc: r.arc,
            verified: Boolean(r.verified),
            dateTime: r.date_str || undefined,
          }))
        );
        if (dup.isExactDuplicate && dup.exactMatch) {
          return jsonWithHeaders(
            { error: `Duplicate question matches #${dup.exactMatch.id}`, duplicateId: dup.exactMatch.id },
            409,
            cors
          );
        }

        const sources = getEntrySources(data);
        const dateStr = data.dateTime || data.date || null;

        await env.DB.prepare(
          `INSERT INTO qna_entries (id, question, answer, characters_json, topics_json, arc, sources_json, verified, date_str, importance, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now'), ?)`
        )
          .bind(
            data.id,
            data.question,
            data.answer,
            JSON.stringify(data.characters),
            JSON.stringify(data.topics),
            data.arc,
            JSON.stringify(sources),
            data.verified ? 1 : 0,
            dateStr,
            importance,
            admin.id
          )
          .run();

        await Promise.all([
          upsertArchiveFts(env.DB, {
            entryType: "qna",
            id: data.id,
            arc: data.arc,
            title: data.question,
            body: data.answer,
            characters: data.characters,
            topics: data.topics,
          }),
          mergeTagRegistries(env.DB, data.characters, data.topics, admin.id),
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "qna",
            targetId: data.id,
            action: "create",
            beforeObj: null,
            afterObj: { ...data, sources, importance },
          }),
          markShardDirty(env.DB, qnaShardKey(data.arc)),
        ]);

        return jsonWithHeaders({ success: true, entry: { ...data, sources, importance } }, 201, cors);
      }

      if (pathname.startsWith("/api/admin/qna/")) {
        const id = decodeURIComponent(pathname.replace("/api/admin/qna/", ""));
        const existingRow = await env.DB.prepare("SELECT * FROM qna_entries WHERE id = ?")
          .bind(id)
          .first<Record<string, unknown>>();

        if (method === "GET") {
          if (!existingRow || existingRow.deleted_at) {
            return jsonWithHeaders({ error: "Entry not found" }, 404, cors);
          }
          return jsonWithHeaders(rowToQna(existingRow), 200, cors);
        }

        if (method === "PUT") {
          if (!existingRow || existingRow.deleted_at) {
            return jsonWithHeaders({ error: "Entry not found" }, 404, cors);
          }
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = id;

          const validated = qnaEntrySchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const data = validated.data;
          const importance =
            typeof parsed.importance === "number" && parsed.importance >= 1 && parsed.importance <= 10
              ? Math.round(parsed.importance)
              : (existingRow.importance as number | null) ?? null;

          const configs = await getAdminConfigs(env.DB);
          const validArcs = new Set(["general", ...configs.arcs.map((a) => a.slug), ...configs.ifRoutes.map((r) => r.slug)]);
          if (!validArcs.has(data.arc)) {
            return jsonWithHeaders({ error: `Invalid arc "${data.arc}"` }, 400, cors);
          }

          if (normalizeQuestion(String(existingRow.question || "")) !== normalizeQuestion(data.question)) {
            const allRows = await env.DB.prepare(
              "SELECT id, question, arc, verified, date_str FROM qna_entries WHERE deleted_at IS NULL"
            ).all<{ id: string; question: string; arc: string; verified: number; date_str: string | null }>();
            const dup = findDuplicates(
              data.question,
              allRows.results.map((r) => ({
                id: r.id,
                question: r.question,
                arc: r.arc,
                verified: Boolean(r.verified),
                dateTime: r.date_str || undefined,
              })),
              id
            );
            if (dup.isExactDuplicate && dup.exactMatch) {
              return jsonWithHeaders(
                { error: `Duplicate question matches #${dup.exactMatch.id}`, duplicateId: dup.exactMatch.id },
                409,
                cors
              );
            }
          }

          const sources = getEntrySources(data);
          const dateStr = data.dateTime || data.date || null;
          const oldArc = String(existingRow.arc);

          await env.DB.prepare(
            `UPDATE qna_entries
             SET question = ?, answer = ?, characters_json = ?, topics_json = ?, arc = ?, sources_json = ?, verified = ?, date_str = ?, importance = ?, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(
              data.question,
              data.answer,
              JSON.stringify(data.characters),
              JSON.stringify(data.topics),
              data.arc,
              JSON.stringify(sources),
              data.verified ? 1 : 0,
              dateStr,
              importance,
              admin.id,
              id
            )
            .run();

          const tasks: Promise<unknown>[] = [
            upsertArchiveFts(env.DB, {
              entryType: "qna",
              id,
              arc: data.arc,
              title: data.question,
              body: data.answer,
              characters: data.characters,
              topics: data.topics,
            }),
            mergeTagRegistries(env.DB, data.characters, data.topics, admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "qna",
              targetId: id,
              action: "update",
              beforeObj: rowToQna(existingRow),
              afterObj: { ...data, sources, importance },
            }),
            markShardDirty(env.DB, qnaShardKey(data.arc)),
          ];
          if (oldArc !== data.arc) {
            tasks.push(markShardDirty(env.DB, qnaShardKey(oldArc)));
          }
          await Promise.all(tasks);

          return jsonWithHeaders({ success: true, entry: { ...data, sources, importance } }, 200, cors);
        }

        if (method === "DELETE") {
          if (!existingRow || existingRow.deleted_at) {
            return jsonWithHeaders({ error: "Entry not found" }, 404, cors);
          }
          await env.DB.prepare(
            "UPDATE qna_entries SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, id)
            .run();

          await Promise.all([
            deleteArchiveFts(env.DB, "qna", id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "qna",
              targetId: id,
              action: "delete",
              beforeObj: rowToQna(existingRow),
              afterObj: null,
            }),
            markShardDirty(env.DB, qnaShardKey(String(existingRow.arc))),
          ]);
          return jsonWithHeaders({ success: true, message: `Soft-deleted ${id}` }, 200, cors);
        }
      }

      // --- Trivia Admin Endpoints ---
      if (pathname === "/api/admin/trivia/next-id" && method === "GET") {
        const nextId = await nextTriviaId(env.DB);
        return jsonWithHeaders({ nextId }, 200, cors);
      }

      if (pathname === "/api/admin/trivia" && method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT * FROM trivia_entries WHERE deleted_at IS NULL ORDER BY id ASC"
        ).all<Record<string, unknown>>();
        return jsonWithHeaders(rows.results.map(rowToTrivia), 200, cors);
      }

      if (pathname === "/api/admin/trivia/check-duplicate" && method === "POST") {
        const { text, currentId } = (await request.json().catch(() => ({}))) as {
          text?: string;
          currentId?: string;
        };
        const rows = await env.DB.prepare(
          "SELECT id, title, text, arc, verified, date_str FROM trivia_entries WHERE deleted_at IS NULL"
        ).all<{ id: string; title: string | null; text: string; arc: string; verified: number; date_str: string | null }>();
        const entries = rows.results.map((r) => ({
          id: r.id,
          title: r.title || "",
          text: r.text,
          arc: r.arc,
          verified: Boolean(r.verified),
          dateTime: r.date_str || undefined,
        }));
        return jsonWithHeaders(findTriviaDuplicates(text || "", entries, currentId || null), 200, cors);
      }

      if (pathname === "/api/admin/trivia/parse-quick-paste" && method === "POST") {
        const { rawText } = (await request.json().catch(() => ({}))) as { rawText?: string };
        const configs = await getAdminConfigs(env.DB);
        return jsonWithHeaders({ success: true, parsed: parseTriviaQuickPaste(rawText || "", configs) }, 200, cors);
      }

      if (pathname === "/api/admin/trivia" && method === "POST") {
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        parsed.id = parsed.id ? normalizeTriviaId(String(parsed.id)) : await nextTriviaId(env.DB);

        const validated = triviaEntrySchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const data = validated.data;
        const importance =
          typeof parsed.importance === "number" && parsed.importance >= 1 && parsed.importance <= 10
            ? Math.round(parsed.importance)
            : null;
        const sources = getEntrySources(data);
        const dateStr = data.dateTime || data.date || null;

        await env.DB.prepare(
          `INSERT INTO trivia_entries (id, title, text, characters_json, topics_json, arc, sources_json, verified, date_str, importance, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, datetime('now'), ?)`
        )
          .bind(
            data.id,
            data.title ?? null,
            data.text,
            JSON.stringify(data.characters),
            JSON.stringify(data.topics),
            data.arc,
            JSON.stringify(sources),
            data.verified ? 1 : 0,
            dateStr,
            importance,
            admin.id
          )
          .run();

        await Promise.all([
          upsertArchiveFts(env.DB, {
            entryType: "trivia",
            id: data.id,
            arc: data.arc,
            title: data.title || "",
            body: data.text,
            characters: data.characters,
            topics: data.topics,
          }),
          mergeTagRegistries(env.DB, data.characters, data.topics, admin.id),
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "trivia",
            targetId: data.id,
            action: "create",
            beforeObj: null,
            afterObj: { ...data, sources, importance },
          }),
          markShardDirty(env.DB, "trivia"),
        ]);
        return jsonWithHeaders({ success: true, entry: { ...data, sources, importance } }, 201, cors);
      }

      if (pathname.startsWith("/api/admin/trivia/")) {
        const id = normalizeTriviaId(decodeURIComponent(pathname.replace("/api/admin/trivia/", "")));
        const existingRow = await env.DB.prepare("SELECT * FROM trivia_entries WHERE id = ?")
          .bind(id)
          .first<Record<string, unknown>>();

        if (method === "GET") {
          if (!existingRow || existingRow.deleted_at) return jsonWithHeaders({ error: "Not found" }, 404, cors);
          return jsonWithHeaders(rowToTrivia(existingRow), 200, cors);
        }

        if (method === "PUT") {
          if (!existingRow || existingRow.deleted_at) return jsonWithHeaders({ error: "Not found" }, 404, cors);
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = id;

          const validated = triviaEntrySchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const data = validated.data;
          const importance =
            typeof parsed.importance === "number" && parsed.importance >= 1 && parsed.importance <= 10
              ? Math.round(parsed.importance)
              : (existingRow.importance as number | null) ?? null;
          const sources = getEntrySources(data);
          const dateStr = data.dateTime || data.date || null;

          await env.DB.prepare(
            `UPDATE trivia_entries
             SET title = ?, text = ?, characters_json = ?, topics_json = ?, arc = ?, sources_json = ?, verified = ?, date_str = ?, importance = ?, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(
              data.title ?? null,
              data.text,
              JSON.stringify(data.characters),
              JSON.stringify(data.topics),
              data.arc,
              JSON.stringify(sources),
              data.verified ? 1 : 0,
              dateStr,
              importance,
              admin.id,
              id
            )
            .run();

          await Promise.all([
            upsertArchiveFts(env.DB, {
              entryType: "trivia",
              id,
              arc: data.arc,
              title: data.title || "",
              body: data.text,
              characters: data.characters,
              topics: data.topics,
            }),
            mergeTagRegistries(env.DB, data.characters, data.topics, admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "trivia",
              targetId: id,
              action: "update",
              beforeObj: rowToTrivia(existingRow),
              afterObj: { ...data, sources, importance },
            }),
            markShardDirty(env.DB, "trivia"),
          ]);
          return jsonWithHeaders({ success: true, entry: { ...data, sources, importance } }, 200, cors);
        }

        if (method === "DELETE") {
          if (!existingRow || existingRow.deleted_at) return jsonWithHeaders({ error: "Not found" }, 404, cors);
          await env.DB.prepare(
            "UPDATE trivia_entries SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, id)
            .run();

          await Promise.all([
            deleteArchiveFts(env.DB, "trivia", id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "trivia",
              targetId: id,
              action: "delete",
              beforeObj: rowToTrivia(existingRow),
              afterObj: null,
            }),
            markShardDirty(env.DB, "trivia"),
          ]);
          return jsonWithHeaders({ success: true, message: `Soft-deleted ${id}` }, 200, cors);
        }
      }

      // --- Timeline Event Inline Editing ---
      if (pathname === "/api/admin/timeline" && method === "POST") {
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        if (!parsed.id && typeof parsed.name === "string" && parsed.name.trim()) {
          parsed.id = slugifyId(parsed.name) || `ev-${Date.now().toString(36)}`;
        }
        const validated = timelineEventSchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const ev = validated.data;
        await env.DB.prepare(
          `INSERT INTO timeline_events (id, era_id, sort_order, arc, importance, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, NULL, ?, ?, NULL, datetime('now'), ?)`
        )
          .bind(ev.id, ev.eraId, ev.order ?? 0, ev.importance ?? null, JSON.stringify(ev), admin.id)
          .run();
        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "timeline_event",
            targetId: ev.id,
            action: "create",
            beforeObj: null,
            afterObj: ev,
          }),
          markShardDirty(env.DB, "timeline"),
        ]);
        return jsonWithHeaders({ success: true, entry: ev }, 201, cors);
      }

      if (pathname.startsWith("/api/admin/timeline/")) {
        const id = decodeURIComponent(pathname.replace("/api/admin/timeline/", ""));
        const existing = await env.DB.prepare("SELECT * FROM timeline_events WHERE id = ?")
          .bind(id)
          .first<{ id: string; data_json: string; deleted_at: string | null }>();

        if (method === "PUT") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Event not found" }, 404, cors);
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = id;
          const validated = timelineEventSchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const ev = validated.data;
          await env.DB.prepare(
            `UPDATE timeline_events
             SET era_id = ?, sort_order = ?, arc = NULL, importance = ?, data_json = ?, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(ev.eraId, ev.order ?? 0, ev.importance ?? null, JSON.stringify(ev), admin.id, id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "timeline_event",
              targetId: id,
              action: "update",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: ev,
            }),
            markShardDirty(env.DB, "timeline"),
          ]);
          return jsonWithHeaders({ success: true, entry: ev }, 200, cors);
        }

        if (method === "DELETE") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Event not found" }, 404, cors);
          await env.DB.prepare(
            "UPDATE timeline_events SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "timeline_event",
              targetId: id,
              action: "delete",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: null,
            }),
            markShardDirty(env.DB, "timeline"),
          ]);
          return jsonWithHeaders({ success: true }, 200, cors);
        }
      }

      // --- Anime Episode Inline Editing ---
      if (pathname === "/api/admin/anime/suggest-tags" && method === "POST") {
        const { text } = (await request.json().catch(() => ({}))) as { text?: string };
        const configs = await getAdminConfigs(env.DB);
        return jsonWithHeaders(suggestAnimeTags(text || "", configs.characters, configs.topics), 200, cors);
      }

      const animeMatch = pathname.match(/^\/api\/admin\/anime\/([^/]+)\/(\d+)$/);
      if (animeMatch && method === "PUT") {
        const seasonId = decodeURIComponent(animeMatch[1]);
        const episodeNumber = parseInt(animeMatch[2], 10);
        const existing = await env.DB.prepare(
          "SELECT id, data_json FROM anime_episodes WHERE season_id = ? AND episode_number = ? AND deleted_at IS NULL"
        )
          .bind(seasonId, episodeNumber)
          .first<{ id: string; data_json: string }>();

        if (!existing) return jsonWithHeaders({ error: "Episode not found" }, 404, cors);
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);

        const validated = episodeCommentarySchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const ep = validated.data;
        await env.DB.prepare(
          "UPDATE anime_episodes SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
        )
          .bind(JSON.stringify(ep), admin.id, existing.id)
          .run();

        await Promise.all([
          mergeTagRegistries(
            env.DB,
            ep.comments.flatMap((c) => c.characters || []),
            ep.comments.flatMap((c) => c.topics || []),
            admin.id
          ),
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "anime_episode",
            targetId: existing.id,
            action: "update",
            beforeObj: JSON.parse(existing.data_json),
            afterObj: ep,
          }),
          markShardDirty(env.DB, `anime-${seasonId}`),
        ]);
        return jsonWithHeaders({ success: true, entry: ep }, 200, cors);
      }

      // --- Anime Seasons & Episode Lists / Creation ---
      if (pathname === "/api/admin/anime" && method === "GET") {
        const [seasons, episodes] = await Promise.all([
          env.DB.prepare("SELECT data_json FROM anime_seasons WHERE deleted_at IS NULL ORDER BY sort_order ASC")
            .all<{ data_json: string }>(),
          env.DB.prepare("SELECT id, season_id, episode_number, data_json FROM anime_episodes WHERE deleted_at IS NULL ORDER BY season_id ASC, episode_number ASC")
            .all<{ id: string; season_id: string; episode_number: number; data_json: string }>(),
        ]);
        return jsonWithHeaders(
          {
            seasons: seasons.results.map((r) => JSON.parse(r.data_json)),
            episodes: episodes.results.map((r) => JSON.parse(r.data_json)),
          },
          200,
          cors
        );
      }

      if (pathname.startsWith("/api/admin/anime-season/") && method === "PUT") {
        const seasonId = decodeURIComponent(pathname.replace("/api/admin/anime-season/", ""));
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        parsed.id = seasonId;
        const validated = animeCatalogEntrySchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const season = validated.data;
        const existing = await env.DB.prepare("SELECT data_json FROM anime_seasons WHERE id = ?")
          .bind(seasonId)
          .first<{ data_json: string }>();

        await env.DB.prepare(
          `INSERT INTO anime_seasons (id, sort_order, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, NULL, datetime('now'), ?)
           ON CONFLICT(id) DO UPDATE SET sort_order = excluded.sort_order, data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(season.id, season.order, JSON.stringify(season), admin.id)
          .run();

        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "anime_season",
            targetId: season.id,
            action: existing ? "update" : "create",
            beforeObj: existing ? JSON.parse(existing.data_json) : null,
            afterObj: season,
          }),
          markShardDirty(env.DB, "anime-catalog"),
        ]);
        return jsonWithHeaders({ success: true, entry: season }, existing ? 200 : 201, cors);
      }

      if (pathname.startsWith("/api/admin/anime/") && method === "POST") {
        const seasonId = decodeURIComponent(pathname.replace("/api/admin/anime/", ""));
        if (seasonId && !seasonId.includes("/")) {
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.seasonId = seasonId;
          const validated = episodeCommentarySchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const ep = validated.data;
          await env.DB.prepare(
            `INSERT INTO anime_episodes (id, season_id, episode_number, data_json, deleted_at, updated_at, updated_by)
             VALUES (?, ?, ?, ?, NULL, datetime('now'), ?)
             ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
          )
            .bind(ep.id, ep.seasonId, ep.episodeNumber, JSON.stringify(ep), admin.id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "anime_episode",
              targetId: ep.id,
              action: "create",
              beforeObj: null,
              afterObj: ep,
            }),
            markShardDirty(env.DB, `anime-${seasonId}`),
          ]);
          return jsonWithHeaders({ success: true, entry: ep }, 201, cors);
        }
      }

      // --- Characters Inline & Studio Editing ---
      if (pathname === "/api/admin/characters") {
        if (method === "GET") {
          const rows = await env.DB.prepare(
            "SELECT data_json FROM characters WHERE deleted_at IS NULL ORDER BY name ASC"
          ).all<{ data_json: string }>();
          return jsonWithHeaders({ entries: rows.results.map((r) => JSON.parse(r.data_json)) }, 200, cors);
        }
        if (method === "POST") {
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          if (!parsed.id && typeof parsed.name === "string" && parsed.name.trim()) {
            parsed.id = slugifyId(parsed.name) || `char-${Date.now().toString(36)}`;
          }
          const validated = characterSchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const ch = validated.data;
          const existing = await env.DB.prepare("SELECT id FROM characters WHERE id = ?")
            .bind(ch.id)
            .first<{ id: string }>();
          if (existing) {
            return jsonWithHeaders({ error: `Character ID "${ch.id}" already exists` }, 409, cors);
          }
          if (ch.relationships.length > 0) {
            const [liveRows, configs] = await Promise.all([
              env.DB.prepare("SELECT id FROM characters WHERE deleted_at IS NULL").all<{ id: string }>(),
              getConfigRegistries(env.DB),
            ]);
            const refErrors = validateRelationshipRefs({
              relationships: ch.relationships,
              validCharacterIds: new Set(liveRows.results.map((r) => r.id)),
              validCanonArcSlugs: new Set(["general", ...configs.arcs.map((a) => a.slug)]),
              validIfRouteSlugs: new Set(configs.ifRoutes.filter((r) => r.type === "if").map((r) => r.slug)),
            });
            if (refErrors.length > 0) {
              return jsonWithHeaders({ error: refErrors[0] }, 400, cors);
            }
          }
          await env.DB.prepare(
            `INSERT INTO characters (id, name, arc, data_json, deleted_at, updated_at, updated_by)
             VALUES (?, ?, ?, ?, NULL, datetime('now'), ?)`
          )
            .bind(ch.id, ch.name, ch.arc, JSON.stringify(ch), admin.id)
            .run();
          await Promise.all([
            mergeTagRegistries(env.DB, [ch.name], [], admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "character",
              targetId: ch.id,
              action: "create",
              beforeObj: null,
              afterObj: ch,
            }),
            markShardDirty(env.DB, "characters"),
          ]);
          return jsonWithHeaders({ success: true, entry: ch }, 201, cors);
        }
      }

      if (pathname.startsWith("/api/admin/characters/")) {
        const id = decodeURIComponent(pathname.replace("/api/admin/characters/", ""));
        const existing = await env.DB.prepare("SELECT * FROM characters WHERE id = ?")
          .bind(id)
          .first<{ id: string; data_json: string; deleted_at: string | null }>();

        if (method === "GET") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Character not found" }, 404, cors);
          return jsonWithHeaders(JSON.parse(existing.data_json), 200, cors);
        }
        if (method === "PUT") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Character not found" }, 404, cors);
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = id;
          const validated = characterSchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const ch = validated.data;
          if (ch.relationships.length > 0) {
            const [liveRows, configs] = await Promise.all([
              env.DB.prepare("SELECT id FROM characters WHERE deleted_at IS NULL").all<{ id: string }>(),
              getConfigRegistries(env.DB),
            ]);
            const refErrors = validateRelationshipRefs({
              relationships: ch.relationships,
              validCharacterIds: new Set(liveRows.results.map((r) => r.id)),
              validCanonArcSlugs: new Set(["general", ...configs.arcs.map((a) => a.slug)]),
              validIfRouteSlugs: new Set(configs.ifRoutes.filter((r) => r.type === "if").map((r) => r.slug)),
            });
            if (refErrors.length > 0) {
              return jsonWithHeaders({ error: refErrors[0] }, 400, cors);
            }
          }
          await env.DB.prepare(
            "UPDATE characters SET name = ?, arc = ?, data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(ch.name, ch.arc, JSON.stringify(ch), admin.id, id)
            .run();
          await Promise.all([
            mergeTagRegistries(env.DB, [ch.name], [], admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "character",
              targetId: id,
              action: "update",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: ch,
            }),
            markShardDirty(env.DB, "characters"),
          ]);
          return jsonWithHeaders({ success: true, entry: ch }, 200, cors);
        }
        if (method === "DELETE") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Character not found" }, 404, cors);
          await env.DB.prepare(
            "UPDATE characters SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "character",
              targetId: id,
              action: "delete",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: null,
            }),
            markShardDirty(env.DB, "characters"),
          ]);
          return jsonWithHeaders({ success: true }, 200, cors);
        }
      }

      // --- Twitter Short Stories ---
      if (pathname === "/api/admin/twitter-stories") {
        if (method === "GET") {
          const rows = await env.DB.prepare(
            "SELECT data_json FROM twitter_short_stories WHERE deleted_at IS NULL ORDER BY id DESC"
          ).all<{ data_json: string }>();
          return jsonWithHeaders({ entries: rows.results.map((r) => JSON.parse(r.data_json)) }, 200, cors);
        }
        if (method === "POST") {
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          if (!parsed.id) {
            const maxRow = await env.DB.prepare(
              "SELECT MAX(CAST(SUBSTR(id, 5) AS INTEGER)) AS max_id FROM twitter_short_stories WHERE id LIKE 'TSS-%'"
            ).first<{ max_id: number | null }>();
            parsed.id = `TSS-${String((maxRow?.max_id ?? 0) + 1).padStart(4, "0")}`;
          }
          const validated = twitterShortStorySchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const st = validated.data;
          await env.DB.prepare(
            `INSERT INTO twitter_short_stories (id, arc, data_json, deleted_at, updated_at, updated_by)
             VALUES (?, ?, ?, NULL, datetime('now'), ?)`
          )
            .bind(st.id, st.arc, JSON.stringify(st), admin.id)
            .run();
          await Promise.all([
            mergeTagRegistries(env.DB, st.characters, [], admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "twitter_story",
              targetId: st.id,
              action: "create",
              beforeObj: null,
              afterObj: st,
            }),
            markShardDirty(env.DB, "twitter-short-stories"),
          ]);
          return jsonWithHeaders({ success: true, entry: st }, 201, cors);
        }
      }

      if (pathname.startsWith("/api/admin/twitter-stories/")) {
        const id = decodeURIComponent(pathname.replace("/api/admin/twitter-stories/", ""));
        const existing = await env.DB.prepare("SELECT * FROM twitter_short_stories WHERE id = ?")
          .bind(id)
          .first<{ id: string; data_json: string; deleted_at: string | null }>();

        if (method === "PUT") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Story not found" }, 404, cors);
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = id;
          const validated = twitterShortStorySchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const st = validated.data;
          await env.DB.prepare(
            "UPDATE twitter_short_stories SET arc = ?, data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(st.arc, JSON.stringify(st), admin.id, id)
            .run();
          await Promise.all([
            mergeTagRegistries(env.DB, st.characters, [], admin.id),
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "twitter_story",
              targetId: id,
              action: "update",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: st,
            }),
            markShardDirty(env.DB, "twitter-short-stories"),
          ]);
          return jsonWithHeaders({ success: true, entry: st }, 200, cors);
        }
        if (method === "DELETE") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Story not found" }, 404, cors);
          await env.DB.prepare(
            "UPDATE twitter_short_stories SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "twitter_story",
              targetId: id,
              action: "delete",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: null,
            }),
            markShardDirty(env.DB, "twitter-short-stories"),
          ]);
          return jsonWithHeaders({ success: true }, 200, cors);
        }
      }

      // --- Stories & Supplements ---
      if (pathname === "/api/admin/stories" && method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT data_json FROM stories WHERE deleted_at IS NULL ORDER BY slug ASC"
        ).all<{ data_json: string }>();
        return jsonWithHeaders({ entries: rows.results.map((r) => JSON.parse(r.data_json)) }, 200, cors);
      }

      if (pathname.startsWith("/api/admin/stories/") && method === "PUT") {
        const slug = decodeURIComponent(pathname.replace("/api/admin/stories/", ""));
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        parsed.slug = slug;
        const validated = storyConfigSchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const st = validated.data;
        const existing = await env.DB.prepare("SELECT data_json FROM stories WHERE slug = ?")
          .bind(slug)
          .first<{ data_json: string }>();
        await env.DB.prepare(
          `INSERT INTO stories (slug, name, story_type, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, ?, NULL, datetime('now'), ?)
           ON CONFLICT(slug) DO UPDATE SET name = excluded.name, story_type = excluded.story_type, data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(st.slug, st.name, st.type || "if", JSON.stringify(st), admin.id)
          .run();

        const storiesKv = await env.DB.prepare("SELECT value_json FROM config_kv WHERE key = 'stories'")
          .first<{ value_json: string }>();
        if (storiesKv) {
          try {
            const list = JSON.parse(storiesKv.value_json) as Array<Record<string, unknown>>;
            const idx = list.findIndex((item) => item.slug === slug);
            if (idx >= 0) list[idx] = st;
            else list.push(st);
            await env.DB.prepare(
              "UPDATE config_kv SET value_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = 'stories'"
            )
              .bind(JSON.stringify(list), admin.id)
              .run();
          } catch {
            // ignore malformed stories config_kv
          }
        }

        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "story",
            targetId: slug,
            action: existing ? "update" : "create",
            beforeObj: existing ? JSON.parse(existing.data_json) : null,
            afterObj: st,
          }),
          markShardDirty(env.DB, "config"),
        ]);
        return jsonWithHeaders({ success: true, entry: st }, 200, cors);
      }

      if (pathname === "/api/admin/supplements" && method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT story_slug, data_json FROM supplements WHERE deleted_at IS NULL ORDER BY story_slug, id"
        ).all<{ story_slug: string; data_json: string }>();
        return jsonWithHeaders(
          { entries: rows.results.map((r) => ({ storySlug: r.story_slug, entry: JSON.parse(r.data_json) })) },
          200,
          cors
        );
      }

      const supCreateMatch = pathname.match(/^\/api\/admin\/supplements\/([^/]+)$/);
      if (supCreateMatch && method === "POST") {
        const storySlug = decodeURIComponent(supCreateMatch[1]);
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        const validated = supplementSchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const sup = validated.data;
        await env.DB.prepare(
          `INSERT INTO supplements (id, story_slug, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, NULL, datetime('now'), ?)`
        )
          .bind(sup.id, storySlug, JSON.stringify(sup), admin.id)
          .run();
        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "supplement",
            targetId: `${storySlug}:${sup.id}`,
            action: "create",
            beforeObj: null,
            afterObj: { storySlug, entry: sup },
          }),
          markShardDirty(env.DB, "supplements"),
        ]);
        return jsonWithHeaders({ success: true, storySlug, entry: sup }, 201, cors);
      }

      const supItemMatch = pathname.match(/^\/api\/admin\/supplements\/([^/]+)\/([^/]+)$/);
      if (supItemMatch) {
        const storySlug = decodeURIComponent(supItemMatch[1]);
        const supId = decodeURIComponent(supItemMatch[2]);
        const existing = await env.DB.prepare(
          "SELECT data_json, deleted_at FROM supplements WHERE story_slug = ? AND id = ?"
        )
          .bind(storySlug, supId)
          .first<{ data_json: string; deleted_at: string | null }>();

        if (method === "PUT") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Supplement not found" }, 404, cors);
          const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
          if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          parsed.id = supId;
          const validated = supplementSchema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          const sup = validated.data;
          await env.DB.prepare(
            "UPDATE supplements SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE story_slug = ? AND id = ?"
          )
            .bind(JSON.stringify(sup), admin.id, storySlug, supId)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "supplement",
              targetId: `${storySlug}:${supId}`,
              action: "update",
              beforeObj: { storySlug, entry: JSON.parse(existing.data_json) },
              afterObj: { storySlug, entry: sup },
            }),
            markShardDirty(env.DB, "supplements"),
          ]);
          return jsonWithHeaders({ success: true, storySlug, entry: sup }, 200, cors);
        }

        if (method === "DELETE") {
          if (!existing || existing.deleted_at) return jsonWithHeaders({ error: "Supplement not found" }, 404, cors);
          await env.DB.prepare(
            "UPDATE supplements SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE story_slug = ? AND id = ?"
          )
            .bind(admin.id, storySlug, supId)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "supplement",
              targetId: `${storySlug}:${supId}`,
              action: "delete",
              beforeObj: { storySlug, entry: JSON.parse(existing.data_json) },
              afterObj: null,
            }),
            markShardDirty(env.DB, "supplements"),
          ]);
          return jsonWithHeaders({ success: true }, 200, cors);
        }
      }

      // --- Timeline Meta (Eras, IF Routes & All Events) ---
      if (pathname === "/api/admin/timeline/meta" && method === "GET") {
        const [eras, ifRoutes, events] = await Promise.all([
          env.DB.prepare("SELECT data_json FROM timeline_eras WHERE deleted_at IS NULL ORDER BY sort_order ASC")
            .all<{ data_json: string }>(),
          env.DB.prepare("SELECT data_json FROM timeline_if_routes WHERE deleted_at IS NULL ORDER BY slug ASC")
            .all<{ data_json: string }>(),
          env.DB.prepare("SELECT data_json FROM timeline_events WHERE deleted_at IS NULL ORDER BY era_id ASC, sort_order ASC, id ASC")
            .all<{ data_json: string }>(),
        ]);
        return jsonWithHeaders(
          {
            eras: eras.results.map((r) => JSON.parse(r.data_json)),
            ifRoutes: ifRoutes.results.map((r) => JSON.parse(r.data_json)),
            events: events.results.map((r) => JSON.parse(r.data_json)),
          },
          200,
          cors
        );
      }

      if (pathname.startsWith("/api/admin/timeline-eras/") && method === "PUT") {
        const eraId = decodeURIComponent(pathname.replace("/api/admin/timeline-eras/", ""));
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        parsed.id = eraId;
        const validated = timelineEraSchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const era = validated.data;
        const existing = await env.DB.prepare("SELECT data_json FROM timeline_eras WHERE id = ?")
          .bind(eraId)
          .first<{ data_json: string }>();
        await env.DB.prepare(
          `INSERT INTO timeline_eras (id, sort_order, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, NULL, datetime('now'), ?)
           ON CONFLICT(id) DO UPDATE SET sort_order = excluded.sort_order, data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(era.id, era.order, JSON.stringify(era), admin.id)
          .run();
        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "timeline_era",
            targetId: era.id,
            action: existing ? "update" : "create",
            beforeObj: existing ? JSON.parse(existing.data_json) : null,
            afterObj: era,
          }),
          markShardDirty(env.DB, "timeline"),
        ]);
        return jsonWithHeaders({ success: true, entry: era }, 200, cors);
      }

      if (pathname.startsWith("/api/admin/timeline-ifs/") && method === "PUT") {
        const slug = decodeURIComponent(pathname.replace("/api/admin/timeline-ifs/", ""));
        const parsed = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!parsed) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
        parsed.slug = slug;
        const validated = timelineIfRouteSchema.safeParse(parsed);
        if (!validated.success) {
          return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
        }
        const route = validated.data;
        const existing = await env.DB.prepare("SELECT data_json FROM timeline_if_routes WHERE slug = ?")
          .bind(slug)
          .first<{ data_json: string }>();
        await env.DB.prepare(
          `INSERT INTO timeline_if_routes (slug, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, NULL, datetime('now'), ?)
           ON CONFLICT(slug) DO UPDATE SET data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(route.slug, JSON.stringify(route), admin.id)
          .run();
        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "timeline_if",
            targetId: route.slug,
            action: existing ? "update" : "create",
            beforeObj: existing ? JSON.parse(existing.data_json) : null,
            afterObj: route,
          }),
          markShardDirty(env.DB, "timeline"),
        ]);
        return jsonWithHeaders({ success: true, entry: route }, 200, cors);
      }

      // --- Constellations Data ---
      if (pathname === "/api/admin/constellations" && method === "GET") {
        const rows = await env.DB.prepare("SELECT key, data_json FROM constellation_data")
          .all<{ key: string; data_json: string }>();
        const out: Record<string, unknown> = { stars: [], constellations: [], characterStars: [] };
        for (const r of rows.results) {
          if (r.key === "character-stars") out.characterStars = JSON.parse(r.data_json);
          else out[r.key] = JSON.parse(r.data_json);
        }
        return jsonWithHeaders(out, 200, cors);
      }

      if (pathname === "/api/admin/constellations/star-bundle" && method === "PUT") {
        const parsed = (await request.json().catch(() => null)) as {
          star?: unknown;
          characterStar?: unknown;
        } | null;
        if (!parsed?.star) return jsonWithHeaders({ error: "Star payload required" }, 400, cors);
        const starVal = starSchema.safeParse(parsed.star);
        if (!starVal.success) {
          return jsonWithHeaders({ error: starVal.error.issues[0]?.message || "Invalid star" }, 400, cors);
        }
        let charStarVal: z.infer<typeof characterStarSchema> | null = null;
        if (parsed.characterStar) {
          const csRes = characterStarSchema.safeParse(parsed.characterStar);
          if (!csRes.success) {
            return jsonWithHeaders({ error: csRes.error.issues[0]?.message || "Invalid character star lore" }, 400, cors);
          }
          charStarVal = csRes.data;
        }

        const [starsRow, csRow] = await Promise.all([
          env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'stars'").first<{ data_json: string }>(),
          env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'character-stars'").first<{ data_json: string }>(),
        ]);
        const starsList = starsRow ? (JSON.parse(starsRow.data_json) as Array<z.infer<typeof starSchema>>) : [];
        const beforeStar = starsList.find((s) => s.id === starVal.data.id) || null;
        const nextStars = beforeStar
          ? starsList.map((s) => (s.id === starVal.data.id ? starVal.data : s))
          : [...starsList, starVal.data];

        await env.DB.prepare(
          `INSERT INTO constellation_data (key, data_json, updated_at, updated_by)
           VALUES ('stars', ?, datetime('now'), ?)
           ON CONFLICT(key) DO UPDATE SET data_json = excluded.data_json, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(JSON.stringify(nextStars), admin.id)
          .run();

        let nextCharStars: Array<z.infer<typeof characterStarSchema>> | undefined;
        let beforeCs: z.infer<typeof characterStarSchema> | null = null;
        if (charStarVal) {
          const csList = csRow ? (JSON.parse(csRow.data_json) as Array<z.infer<typeof characterStarSchema>>) : [];
          beforeCs = csList.find((c) => c.characterId === charStarVal!.characterId || c.starId === charStarVal!.starId) || null;
          nextCharStars = beforeCs
            ? csList.map((c) => (c.characterId === charStarVal!.characterId || c.starId === charStarVal!.starId ? charStarVal! : c))
            : [...csList, charStarVal];
          await env.DB.prepare(
            `INSERT INTO constellation_data (key, data_json, updated_at, updated_by)
             VALUES ('character-stars', ?, datetime('now'), ?)
             ON CONFLICT(key) DO UPDATE SET data_json = excluded.data_json, updated_at = datetime('now'), updated_by = excluded.updated_by`
          )
            .bind(JSON.stringify(nextCharStars), admin.id)
            .run();
        }

        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "constellation_star",
            targetId: starVal.data.id,
            action: beforeStar ? "update" : "create",
            beforeObj: { star: beforeStar, characterStar: beforeCs },
            afterObj: { star: starVal.data, characterStar: charStarVal },
          }),
          markShardDirty(env.DB, "constellations"),
        ]);

        return jsonWithHeaders({ success: true, star: starVal.data, characterStar: charStarVal }, 200, cors);
      }

      if (pathname.startsWith("/api/admin/constellations/")) {
        const key = decodeURIComponent(pathname.replace("/api/admin/constellations/", ""));
        if (key !== "stars" && key !== "constellations" && key !== "character-stars") {
          return jsonWithHeaders({ error: "Invalid constellation dataset key" }, 400, cors);
        }
        const existing = await env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = ?")
          .bind(key)
          .first<{ data_json: string }>();
        if (method === "GET") {
          return jsonWithHeaders({ key, data: existing ? JSON.parse(existing.data_json) : [] }, 200, cors);
        }
        if (method === "PUT") {
          const parsed = (await request.json().catch(() => null)) as unknown;
          const schema =
            key === "stars"
              ? starSchema.array()
              : key === "constellations"
              ? constellationSchema.array()
              : characterStarSchema.array();
          const validated = schema.safeParse(parsed);
          if (!validated.success) {
            return jsonWithHeaders({ error: validated.error.issues[0]?.message || "Schema error" }, 400, cors);
          }
          await env.DB.prepare(
            `INSERT INTO constellation_data (key, data_json, updated_at, updated_by)
             VALUES (?, ?, datetime('now'), ?)
             ON CONFLICT(key) DO UPDATE SET data_json = excluded.data_json, updated_at = datetime('now'), updated_by = excluded.updated_by`
          )
            .bind(key, JSON.stringify(validated.data), admin.id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "constellation_data",
              targetId: key,
              action: "update",
              beforeObj: existing ? JSON.parse(existing.data_json) : null,
              afterObj: validated.data,
            }),
            markShardDirty(env.DB, "constellations"),
          ]);
          return jsonWithHeaders({ success: true, key, count: validated.data.length }, 200, cors);
        }
      }

      // --- Power System Categories & Entries ---
      if (pathname === "/api/admin/power-system" && method === "GET") {
        const [cats, entries] = await Promise.all([
          env.DB.prepare("SELECT data_json FROM power_system_categories ORDER BY sort_order ASC, slug ASC")
            .all<{ data_json: string }>(),
          env.DB.prepare("SELECT data_json FROM power_system_entries WHERE deleted_at IS NULL ORDER BY category ASC, name ASC")
            .all<{ data_json: string }>(),
        ]);
        return jsonWithHeaders(
          {
            categories: cats.results.map((r) => JSON.parse(r.data_json)),
            entries: entries.results.map((r) => JSON.parse(r.data_json)),
          },
          200,
          cors
        );
      }

      if (pathname.startsWith("/api/admin/power-system/category/") && method === "PUT") {
        const slug = decodeURIComponent(pathname.replace("/api/admin/power-system/category/", ""));
        if (!isPowerSystemCategorySlug(slug)) {
          return jsonWithHeaders({ error: `Invalid power system category "${slug}"` }, 400, cors);
        }
        const raw = await request.json().catch(() => null);
        const parsed = powerSystemCategorySchema.safeParse(raw);
        if (!parsed.success) {
          return jsonWithHeaders(
            { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
            400,
            cors
          );
        }
        if (parsed.data.slug !== slug) {
          return jsonWithHeaders({ error: "Category slug in body does not match URL" }, 400, cors);
        }
        const validArcs = await getValidArcSet(env.DB);
        const arcErr = [parsed.data.arc, ...parsed.data.overviewSections.map((s) => s.arc), ...parsed.data.images.map((img) => img.arc || "general")].find(
          (a) => !validArcs.has(a)
        );
        if (arcErr) {
          return jsonWithHeaders({ error: `Unknown arc slug "${arcErr}"` }, 400, cors);
        }

        const existing = await env.DB.prepare("SELECT data_json FROM power_system_categories WHERE slug = ?")
          .bind(slug)
          .first<{ data_json: string }>();
        const sortOrder = POWER_SYSTEM_CATEGORY_MAP[slug].order;
        await env.DB.prepare(
          `INSERT INTO power_system_categories (slug, sort_order, arc, data_json, updated_at, updated_by)
           VALUES (?, ?, ?, ?, datetime('now'), ?)
           ON CONFLICT(slug) DO UPDATE SET sort_order = excluded.sort_order, arc = excluded.arc, data_json = excluded.data_json, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(slug, sortOrder, parsed.data.arc, JSON.stringify(parsed.data), admin.id)
          .run();

        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "power_system_category",
            targetId: slug,
            action: existing ? "update" : "create",
            beforeObj: existing ? JSON.parse(existing.data_json) : null,
            afterObj: parsed.data,
          }),
          markShardDirty(env.DB, "power-system"),
        ]);
        return jsonWithHeaders({ success: true, category: parsed.data }, 200, cors);
      }

      if (pathname === "/api/admin/power-system/entry" && method === "POST") {
        const raw = await request.json().catch(() => null);
        const parsed = powerSystemEntrySchema.safeParse(raw);
        if (!parsed.success) {
          return jsonWithHeaders(
            { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
            400,
            cors
          );
        }
        const entry = parsed.data;
        const validArcs = await getValidArcSet(env.DB);
        const entryArcs = [
          entry.arc,
          ...entry.aliases.map((a) => a.arc),
          ...entry.loreSections.map((s) => s.arc),
          ...entry.holders.map((h) => h.arc),
          ...entry.images.map((i) => i.arc || "general"),
          ...(entry.details.abilities || []).map((a) => a.arc),
          ...(entry.details.terms || []).map((t) => t.arc),
        ];
        const badArc = entryArcs.find((a) => !validArcs.has(a));
        if (badArc) {
          return jsonWithHeaders({ error: `Unknown arc slug "${badArc}"` }, 400, cors);
        }

        const existing = await env.DB.prepare("SELECT id, deleted_at FROM power_system_entries WHERE id = ?")
          .bind(entry.id)
          .first<{ id: string; deleted_at: string | null }>();
        if (existing && !existing.deleted_at) {
          return jsonWithHeaders({ error: `Power system entry "${entry.id}" already exists` }, 409, cors);
        }

        await env.DB.prepare(
          `INSERT INTO power_system_entries (id, category, name, arc, verified, data_json, deleted_at, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, NULL, datetime('now'), ?)
           ON CONFLICT(id) DO UPDATE SET category = excluded.category, name = excluded.name, arc = excluded.arc, verified = excluded.verified, data_json = excluded.data_json, deleted_at = NULL, updated_at = datetime('now'), updated_by = excluded.updated_by`
        )
          .bind(entry.id, entry.category, entry.name, entry.arc, entry.verified ? 1 : 0, JSON.stringify(entry), admin.id)
          .run();

        await Promise.all([
          recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: "power_system_entry",
            targetId: entry.id,
            action: "create",
            beforeObj: null,
            afterObj: entry,
          }),
          mergeTagRegistries(env.DB, [], entry.topics, admin.id),
          markShardDirty(env.DB, "power-system"),
        ]);
        return jsonWithHeaders({ success: true, entry }, 201, cors);
      }

      if (pathname.startsWith("/api/admin/power-system/entry/")) {
        const entryId = decodeURIComponent(pathname.replace("/api/admin/power-system/entry/", ""));
        const existing = await env.DB.prepare(
          "SELECT data_json FROM power_system_entries WHERE id = ? AND deleted_at IS NULL"
        )
          .bind(entryId)
          .first<{ data_json: string }>();
        if (!existing) {
          return jsonWithHeaders({ error: "Power system entry not found" }, 404, cors);
        }

        if (method === "PUT") {
          const raw = await request.json().catch(() => null);
          const parsed = powerSystemEntrySchema.safeParse(raw);
          if (!parsed.success) {
            return jsonWithHeaders(
              { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
              400,
              cors
            );
          }
          const entry = parsed.data;
          if (entry.id !== entryId) {
            return jsonWithHeaders({ error: "Power system entry ID in body does not match URL" }, 400, cors);
          }
          const validArcs = await getValidArcSet(env.DB);
          const entryArcs = [
            entry.arc,
            ...entry.aliases.map((a) => a.arc),
            ...entry.loreSections.map((s) => s.arc),
            ...entry.holders.map((h) => h.arc),
            ...entry.images.map((i) => i.arc || "general"),
            ...(entry.details.abilities || []).map((a) => a.arc),
            ...(entry.details.terms || []).map((t) => t.arc),
          ];
          const badArc = entryArcs.find((a) => !validArcs.has(a));
          if (badArc) {
            return jsonWithHeaders({ error: `Unknown arc slug "${badArc}"` }, 400, cors);
          }

          await env.DB.prepare(
            `UPDATE power_system_entries
             SET category = ?, name = ?, arc = ?, verified = ?, data_json = ?, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(entry.category, entry.name, entry.arc, entry.verified ? 1 : 0, JSON.stringify(entry), admin.id, entryId)
            .run();

          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "power_system_entry",
              targetId: entryId,
              action: "update",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: entry,
            }),
            mergeTagRegistries(env.DB, [], entry.topics, admin.id),
            markShardDirty(env.DB, "power-system"),
          ]);
          return jsonWithHeaders({ success: true, entry }, 200, cors);
        }

        if (method === "DELETE") {
          await env.DB.prepare(
            "UPDATE power_system_entries SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(admin.id, entryId)
            .run();

          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "power_system_entry",
              targetId: entryId,
              action: "delete",
              beforeObj: JSON.parse(existing.data_json),
              afterObj: null,
            }),
            markShardDirty(env.DB, "power-system"),
          ]);
          return jsonWithHeaders({ success: true, id: entryId }, 200, cors);
        }
      }

      // --- Config KV (Reading Guide, Contributors, Tag Lists, Arcs) ---
      if (pathname.startsWith("/api/admin/config/")) {
        const key = decodeURIComponent(pathname.replace("/api/admin/config/", ""));
        const allowedKeys = new Set(["reading_guide", "contributors", "arcs", "stories", "characters", "topics"]);
        if (!allowedKeys.has(key)) {
          return jsonWithHeaders({ error: `Unsupported config key "${key}"` }, 400, cors);
        }
        const existing = await env.DB.prepare("SELECT value_json FROM config_kv WHERE key = ?")
          .bind(key)
          .first<{ value_json: string }>();
        if (method === "GET") {
          return jsonWithHeaders({ key, value: existing ? JSON.parse(existing.value_json) : null }, 200, cors);
        }
        if (method === "PUT") {
          const parsed = (await request.json().catch(() => null)) as unknown;
          if (parsed === null) return jsonWithHeaders({ error: "Invalid JSON body" }, 400, cors);
          let normalized = parsed;
          if (key === "reading_guide") {
            const res = readingGuideSchema.safeParse(parsed);
            if (!res.success) return jsonWithHeaders({ error: res.error.issues[0]?.message || "Invalid reading guide" }, 400, cors);
            normalized = res.data;
          } else if (key === "contributors") {
            if (admin.role !== "owner") {
              return jsonWithHeaders({ error: "Only owner can update contributors" }, 403, cors);
            }
            const res = contributorSchema.array().safeParse(parsed);
            if (!res.success) return jsonWithHeaders({ error: res.error.issues[0]?.message || "Invalid contributors" }, 400, cors);
            normalized = res.data.map((item) => {
              const cleanedLinks = (item.links || [])
                .map((l) => ({
                  platform: l.platform.trim(),
                  ...(l.handle?.trim() ? { handle: l.handle.trim() } : {}),
                  ...(l.url?.trim() ? { url: l.url.trim() } : {}),
                }))
                .filter((l) => Boolean(l.platform));
              const primary = cleanedLinks[0];
              return {
                username: item.username.trim(),
                platform: primary?.platform || item.platform?.trim() || "Reddit",
                ...(primary?.url || item.url?.trim() ? { url: primary?.url || item.url?.trim() } : {}),
                ...(cleanedLinks.length > 0 ? { links: cleanedLinks } : {}),
                description: item.description.trim(),
                ...(item.contribution?.trim() ? { contribution: item.contribution.trim() } : {}),
                ...(item.avatar?.trim() ? { avatar: item.avatar.trim() } : {}),
              };
            });
          } else if (key === "characters" || key === "topics") {
            const res = z.array(z.string().min(1)).safeParse(parsed);
            if (!res.success) return jsonWithHeaders({ error: "Expected string array" }, 400, cors);
            normalized = Array.from(new Set(res.data.map((s) => s.trim()).filter(Boolean))).sort();
          }

          await env.DB.prepare(
            `INSERT INTO config_kv (key, value_json, updated_at, updated_by)
             VALUES (?, ?, datetime('now'), ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now'), updated_by = excluded.updated_by`
          )
            .bind(key, JSON.stringify(normalized), admin.id)
            .run();
          await Promise.all([
            recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "config",
              targetId: key,
              action: "update",
              beforeObj: existing ? JSON.parse(existing.value_json) : null,
              afterObj: normalized,
            }),
            markShardDirty(env.DB, "config"),
          ]);
          return jsonWithHeaders({ success: true, key, value: normalized }, 200, cors);
        }
      }

      // --- Audit Log & Owner Rollback ---
      if (pathname === "/api/admin/audit" && method === "GET") {
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10) || 50));
        const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10) || 0);
        const filterAdmin = (url.searchParams.get("admin") || "").trim().toLowerCase();
        const filterType = (url.searchParams.get("targetType") || "").trim().toLowerCase();

        const clauses: string[] = [];
        const binds: Array<string | number> = [];
        if (filterAdmin) {
          clauses.push("LOWER(admin_id) LIKE ?");
          binds.push(`%${filterAdmin}%`);
        }
        if (filterType) {
          clauses.push("LOWER(target_type) = ?");
          binds.push(filterType);
        }
        const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
        const rows = await env.DB.prepare(
          `SELECT id, admin_id, target_type, target_id, action, created_at,
                  (action = 'create' OR before_json IS NOT NULL) AS can_undo
           FROM audit_log ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`
        )
          .bind(...binds, limit + 1, offset)
          .all<Record<string, unknown>>();

        const hasMore = rows.results.length > limit;
        const entries = rows.results.slice(0, limit).map((r) => ({
          ...r,
          can_undo: Boolean(r.can_undo),
        }));
        return jsonWithHeaders({ entries, hasMore, nextOffset: offset + entries.length }, 200, cors);
      }

      if (pathname.startsWith("/api/admin/audit/") && method === "GET") {
        const auditId = parseInt(pathname.replace("/api/admin/audit/", ""), 10);
        if (Number.isNaN(auditId)) {
          return jsonWithHeaders({ error: "Invalid audit ID" }, 400, cors);
        }
        const row = await env.DB.prepare(
          "SELECT id, admin_id, target_type, target_id, action, before_json, after_json, created_at FROM audit_log WHERE id = ?"
        )
          .bind(auditId)
          .first<{
            id: number;
            admin_id: string;
            target_type: string;
            target_id: string;
            action: string;
            before_json: string | null;
            after_json: string | null;
            created_at: string;
          }>();
        if (!row) return jsonWithHeaders({ error: "Audit entry not found" }, 404, cors);
        return jsonWithHeaders(
          {
            entry: {
              id: row.id,
              admin_id: row.admin_id,
              target_type: row.target_type,
              target_id: row.target_id,
              action: row.action,
              created_at: row.created_at,
              before: row.before_json ? JSON.parse(row.before_json) : null,
              after: row.after_json ? JSON.parse(row.after_json) : null,
            },
          },
          200,
          cors
        );
      }

      if (pathname.startsWith("/api/admin/restore/") && method === "POST") {
        if (admin.role !== "owner") {
          return jsonWithHeaders({ error: "Only owner can restore or undo history" }, 403, cors);
        }
        const auditId = parseInt(pathname.replace("/api/admin/restore/", ""), 10);
        const row = await env.DB.prepare("SELECT * FROM audit_log WHERE id = ?")
          .bind(auditId)
          .first<{
            id: number;
            target_type: string;
            target_id: string;
            action: string;
            before_json: string | null;
            after_json: string | null;
          }>();

        if (!row) {
          return jsonWithHeaders({ error: "Audit entry not found" }, 404, cors);
        }

        const prev = row.before_json ? (JSON.parse(row.before_json) as Record<string, unknown>) : null;
        const after = row.after_json ? (JSON.parse(row.after_json) as Record<string, unknown>) : null;

        // Undo a brand-new "create" action by soft-deleting / removing the created record
        if (row.action === "create") {
          if (row.target_type === "qna") {
            const arc = String(after?.arc || "general");
            await Promise.all([
              env.DB.prepare("UPDATE qna_entries SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?")
                .bind(admin.id, row.target_id)
                .run(),
              deleteArchiveFts(env.DB, "qna", row.target_id),
              markShardDirty(env.DB, qnaShardKey(arc)),
            ]);
          } else if (row.target_type === "trivia") {
            await Promise.all([
              env.DB.prepare("UPDATE trivia_entries SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE id = ?")
                .bind(admin.id, row.target_id)
                .run(),
              deleteArchiveFts(env.DB, "trivia", row.target_id),
              markShardDirty(env.DB, "trivia"),
            ]);
          } else if (row.target_type === "constellation_star") {
            const [starsRow, csRow] = await Promise.all([
              env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'stars'").first<{ data_json: string }>(),
              env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'character-stars'").first<{ data_json: string }>(),
            ]);
            const starsList = starsRow ? (JSON.parse(starsRow.data_json) as Array<{ id: string }>) : [];
            const filteredStars = starsList.filter((s) => s.id !== row.target_id);
            await env.DB.prepare(
              "UPDATE constellation_data SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = 'stars'"
            )
              .bind(JSON.stringify(filteredStars), admin.id)
              .run();
            if (csRow && !prev?.characterStar && after?.characterStar) {
              const csList = JSON.parse(csRow.data_json) as Array<{ starId?: string }>;
              const filteredCs = csList.filter((c) => c.starId !== row.target_id);
              await env.DB.prepare(
                "UPDATE constellation_data SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = 'character-stars'"
              )
                .bind(JSON.stringify(filteredCs), admin.id)
                .run();
            }
            await markShardDirty(env.DB, "constellations");
          } else {
            const softDeleteByTable: Record<string, { table: string; pk: string; shard: string }> = {
              timeline_event: { table: "timeline_events", pk: "id", shard: "timeline" },
              timeline_era: { table: "timeline_eras", pk: "id", shard: "timeline" },
              timeline_if: { table: "timeline_if_routes", pk: "slug", shard: "timeline" },
              character: { table: "characters", pk: "id", shard: "characters" },
              twitter_story: { table: "twitter_short_stories", pk: "id", shard: "twitter-short-stories" },
              story: { table: "stories", pk: "slug", shard: "config" },
              anime_episode: { table: "anime_episodes", pk: "id", shard: `anime-${String(after?.seasonId || "")}` },
              anime_season: { table: "anime_seasons", pk: "id", shard: "anime-catalog" },
              power_system_entry: { table: "power_system_entries", pk: "id", shard: "power-system" },
            };
            if (row.target_type === "supplement") {
              const [storySlug, supId] = row.target_id.split(":");
              await Promise.all([
                env.DB.prepare(
                  "UPDATE supplements SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE story_slug = ? AND id = ?"
                )
                  .bind(admin.id, storySlug || "", supId || "")
                  .run(),
                markShardDirty(env.DB, "supplements"),
              ]);
            } else if (softDeleteByTable[row.target_type]) {
              const spec = softDeleteByTable[row.target_type];
              await Promise.all([
                env.DB.prepare(
                  `UPDATE ${spec.table} SET deleted_at = datetime('now'), updated_at = datetime('now'), updated_by = ? WHERE ${spec.pk} = ?`
                )
                  .bind(admin.id, row.target_id)
                  .run(),
                markShardDirty(env.DB, spec.shard),
              ]);
            } else {
              return jsonWithHeaders({ error: `Unsupported undo create type ${row.target_type}` }, 400, cors);
            }
          }

          await recordAuditLog(env.DB, {
            adminId: admin.id,
            targetType: row.target_type,
            targetId: row.target_id,
            action: "restore",
            beforeObj: after,
            afterObj: { undoneCreateAuditId: row.id },
          });
          return jsonWithHeaders({ success: true, restoredId: row.target_id }, 200, cors);
        }

        if (!prev || !row.before_json) {
          return jsonWithHeaders({ error: "No restorable snapshot for this audit entry" }, 404, cors);
        }
        if (row.target_type === "qna") {
          const arc = String(prev.arc || "general");
          const sources = (prev.sources as unknown[]) || [];
          const chars = (prev.characters as string[]) || [];
          const topics = (prev.topics as string[]) || [];
          await env.DB.prepare(
            `UPDATE qna_entries
             SET question = ?, answer = ?, characters_json = ?, topics_json = ?, arc = ?, sources_json = ?, verified = ?, date_str = ?, importance = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(
              String(prev.question || ""),
              String(prev.answer || ""),
              JSON.stringify(chars),
              JSON.stringify(topics),
              arc,
              JSON.stringify(sources),
              prev.verified ? 1 : 0,
              (prev.dateTime as string) || null,
              typeof prev.importance === "number" ? prev.importance : null,
              admin.id,
              row.target_id
            )
            .run();
          await Promise.all([
            upsertArchiveFts(env.DB, {
              entryType: "qna",
              id: row.target_id,
              arc,
              title: String(prev.question || ""),
              body: String(prev.answer || ""),
              characters: chars,
              topics,
            }),
            markShardDirty(env.DB, qnaShardKey(arc)),
          ]);
        } else if (row.target_type === "trivia") {
          const arc = String(prev.arc || "general");
          const chars = (prev.characters as string[]) || [];
          const topics = (prev.topics as string[]) || [];
          await env.DB.prepare(
            `UPDATE trivia_entries
             SET title = ?, text = ?, characters_json = ?, topics_json = ?, arc = ?, sources_json = ?, verified = ?, date_str = ?, importance = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ?
             WHERE id = ?`
          )
            .bind(
              (prev.title as string) || null,
              String(prev.text || ""),
              JSON.stringify(chars),
              JSON.stringify(topics),
              arc,
              JSON.stringify((prev.sources as unknown[]) || []),
              prev.verified ? 1 : 0,
              (prev.dateTime as string) || null,
              typeof prev.importance === "number" ? prev.importance : null,
              admin.id,
              row.target_id
            )
            .run();
          await Promise.all([
            upsertArchiveFts(env.DB, {
              entryType: "trivia",
              id: row.target_id,
              arc,
              title: String(prev.title || ""),
              body: String(prev.text || ""),
              characters: chars,
              topics,
            }),
            markShardDirty(env.DB, "trivia"),
          ]);
        } else if (row.target_type === "timeline_event") {
          await env.DB.prepare(
            "UPDATE timeline_events SET data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "timeline");
        } else if (row.target_type === "character") {
          await env.DB.prepare(
            "UPDATE characters SET name = ?, arc = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(String(prev.name || ""), String(prev.arc || "general"), row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "characters");
        } else if (row.target_type === "twitter_story") {
          await env.DB.prepare(
            "UPDATE twitter_short_stories SET arc = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(String(prev.arc || "general"), row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "twitter-short-stories");
        } else if (row.target_type === "supplement") {
          const storySlug = String(prev.storySlug || row.target_id.split(":")[0] || "");
          const entry = (prev.entry as Record<string, unknown>) || prev;
          const supId = String(entry.id || row.target_id.split(":")[1] || "");
          await env.DB.prepare(
            "UPDATE supplements SET data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE story_slug = ? AND id = ?"
          )
            .bind(JSON.stringify(entry), admin.id, storySlug, supId)
            .run();
          await markShardDirty(env.DB, "supplements");
        } else if (row.target_type === "anime_episode") {
          const seasonId = String(prev.seasonId || "");
          await env.DB.prepare(
            "UPDATE anime_episodes SET data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(row.before_json, admin.id, row.target_id)
            .run();
          if (seasonId) await markShardDirty(env.DB, `anime-${seasonId}`);
        } else if (row.target_type === "anime_season") {
          await env.DB.prepare(
            "UPDATE anime_seasons SET sort_order = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(Number(prev.order || 99), row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "anime-catalog");
        } else if (row.target_type === "timeline_era") {
          await env.DB.prepare(
            "UPDATE timeline_eras SET sort_order = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(Number(prev.order || 0), row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "timeline");
        } else if (row.target_type === "timeline_if") {
          await env.DB.prepare(
            "UPDATE timeline_if_routes SET data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE slug = ?"
          )
            .bind(row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "timeline");
        } else if (row.target_type === "story") {
          await env.DB.prepare(
            "UPDATE stories SET name = ?, story_type = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE slug = ?"
          )
            .bind(String(prev.name || ""), String(prev.type || "if"), row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "config");
        } else if (row.target_type === "constellation_star") {
          const prevStar = prev.star as { id: string } | null | undefined;
          const prevCs = prev.characterStar as { characterId?: string; starId?: string } | null | undefined;
          const [starsRow, csRow] = await Promise.all([
            env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'stars'").first<{ data_json: string }>(),
            env.DB.prepare("SELECT data_json FROM constellation_data WHERE key = 'character-stars'").first<{ data_json: string }>(),
          ]);
          const starsList = starsRow ? (JSON.parse(starsRow.data_json) as Array<{ id: string }>) : [];
          if (prevStar) {
            const nextStars = starsList.some((s) => s.id === prevStar.id)
              ? starsList.map((s) => (s.id === prevStar.id ? prevStar : s))
              : [...starsList, prevStar];
            await env.DB.prepare(
              "UPDATE constellation_data SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = 'stars'"
            )
              .bind(JSON.stringify(nextStars), admin.id)
              .run();
          }
          if (csRow && prevCs) {
            const csList = JSON.parse(csRow.data_json) as Array<{ characterId?: string; starId?: string }>;
            const nextCs = csList.some(
              (c) => (prevCs.characterId && c.characterId === prevCs.characterId) || (prevCs.starId && c.starId === prevCs.starId)
            )
              ? csList.map((c) =>
                  (prevCs.characterId && c.characterId === prevCs.characterId) || (prevCs.starId && c.starId === prevCs.starId)
                    ? prevCs
                    : c
                )
              : [...csList, prevCs];
            await env.DB.prepare(
              "UPDATE constellation_data SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = 'character-stars'"
            )
              .bind(JSON.stringify(nextCs), admin.id)
              .run();
          }
          await markShardDirty(env.DB, "constellations");
        } else if (row.target_type === "constellation_data") {
          if (row.target_id !== "stars" && row.target_id !== "constellations" && row.target_id !== "character-stars") {
            return jsonWithHeaders({ error: `Invalid constellation key ${row.target_id}` }, 400, cors);
          }
          await env.DB.prepare(
            "UPDATE constellation_data SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = ?"
          )
            .bind(row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "constellations");
        } else if (row.target_type === "power_system_entry") {
          await env.DB.prepare(
            "UPDATE power_system_entries SET category = ?, name = ?, arc = ?, verified = ?, data_json = ?, deleted_at = NULL, updated_at = datetime('now'), updated_by = ? WHERE id = ?"
          )
            .bind(
              String(prev.category || "witch-factors"),
              String(prev.name || ""),
              String(prev.arc || "general"),
              prev.verified ? 1 : 0,
              row.before_json,
              admin.id,
              row.target_id
            )
            .run();
          await markShardDirty(env.DB, "power-system");
        } else if (row.target_type === "power_system_category") {
          const slug = row.target_id;
          const sortOrder = isPowerSystemCategorySlug(slug) ? POWER_SYSTEM_CATEGORY_MAP[slug].order : 99;
          await env.DB.prepare(
            "UPDATE power_system_categories SET sort_order = ?, arc = ?, data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE slug = ?"
          )
            .bind(sortOrder, String(prev.arc || "general"), row.before_json, admin.id, slug)
            .run();
          await markShardDirty(env.DB, "power-system");
        } else if (row.target_type === "config") {
          await env.DB.prepare(
            "UPDATE config_kv SET value_json = ?, updated_at = datetime('now'), updated_by = ? WHERE key = ?"
          )
            .bind(row.before_json, admin.id, row.target_id)
            .run();
          await markShardDirty(env.DB, "config");
        } else {
          return jsonWithHeaders({ error: `Unsupported restore type ${row.target_type}` }, 400, cors);
        }

        await recordAuditLog(env.DB, {
          adminId: admin.id,
          targetType: row.target_type,
          targetId: row.target_id,
          action: "restore",
          beforeObj: null,
          afterObj: prev,
        });

        return jsonWithHeaders({ success: true, restoredId: row.target_id }, 200, cors);
      }

      // --- Media Asset Admin Endpoints ---
      if (pathname === "/api/admin/media" && method === "POST") {
        return handleAdminMediaUpload(request, env, admin, cors);
      }

      if (pathname === "/api/admin/media" && method === "GET") {
        return handleAdminMediaList(url, env, cors);
      }

      if (pathname.startsWith("/api/admin/media/") && method === "PATCH") {
        const mediaId = decodeURIComponent(pathname.slice("/api/admin/media/".length));
        return handleAdminMediaPatch(mediaId, request, env, admin, cors);
      }

      // --- Publish Shards Trigger (Owner only) ---
      if (pathname === "/api/admin/publish" && method === "POST") {
        if (admin.role !== "owner") {
          return jsonWithHeaders({ error: "Only owner can publish shards" }, 403, cors);
        }
        const [dirtyRows, pendingMediaRow, removedMediaRow] = await Promise.all([
          env.DB.prepare("SELECT shard_key FROM shard_versions WHERE dirty = 1").all<{ shard_key: string }>(),
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM media_assets WHERE status = 'pending'")
            .first<{ cnt: number }>()
            .catch(() => null),
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM media_assets WHERE status = 'removed'")
            .first<{ cnt: number }>()
            .catch(() => null),
        ]);
        const dirtyShards = dirtyRows.results.map((r) => r.shard_key);
        const pendingMediaCount = Number(pendingMediaRow?.cnt ?? 0);
        const removedMediaCount = Number(removedMediaRow?.cnt ?? 0);

        if (dirtyShards.length === 0 && pendingMediaCount === 0 && removedMediaCount === 0) {
          return jsonWithHeaders(
            {
              ok: true,
              dirtyShards,
              pendingMediaCount,
              removedMediaCount,
              dispatched: false,
              nothingToPublish: true,
            },
            200,
            cors
          );
        }

        const COOLDOWN_SECONDS = 180;
        const lastDispatch = await env.DB.prepare(
          "SELECT created_at FROM audit_log WHERE target_type = 'publish_shards' ORDER BY id DESC LIMIT 1"
        )
          .first<{ created_at: string }>()
          .catch(() => null);
        if (lastDispatch?.created_at) {
          const parsedMs = Date.parse(
            lastDispatch.created_at.includes("T")
              ? lastDispatch.created_at
              : `${lastDispatch.created_at.replace(" ", "T")}Z`
          );
          if (Number.isFinite(parsedMs)) {
            const elapsedSec = Math.floor((Date.now() - parsedMs) / 1000);
            if (elapsedSec >= 0 && elapsedSec < COOLDOWN_SECONDS) {
              return jsonWithHeaders(
                {
                  ok: true,
                  dirtyShards,
                  pendingMediaCount,
                  removedMediaCount,
                  dispatched: false,
                  alreadyRunning: true,
                  retryAfterSeconds: COOLDOWN_SECONDS - elapsedSec,
                },
                200,
                cors
              );
            }
          }
        }

        let dispatched = false;
        let dispatchStatus: number | undefined;
        if (env.GITHUB_DISPATCH_TOKEN) {
          const ghRes = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
              Accept: "application/vnd.github+json",
              "User-Agent": "od-lagna-worker",
            },
            body: JSON.stringify({ event_type: "publish-shards", client_payload: { admin: admin.username } }),
          });
          dispatched = ghRes.ok;
          dispatchStatus = ghRes.status;
          if (!ghRes.ok) {
            console.error(
              JSON.stringify({
                message: "github_dispatch_failed",
                status: ghRes.status,
                repo: env.GITHUB_REPO,
              })
            );
          } else {
            await recordAuditLog(env.DB, {
              adminId: admin.id,
              targetType: "publish_shards",
              targetId: "publish-shards",
              action: "create",
              beforeObj: null,
              afterObj: { dirtyShards, pendingMediaCount, removedMediaCount },
            });
          }
        }
        return jsonWithHeaders(
          {
            ok: true,
            dirtyShards,
            pendingMediaCount,
            removedMediaCount,
            dispatched,
            ...(dispatchStatus !== undefined && !dispatched ? { dispatchStatus } : {}),
          },
          200,
          cors
        );
      }

      return jsonWithHeaders({ error: "Not found" }, 404, cors);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      console.error(JSON.stringify({ message: "unhandled error", error: msg, path: pathname }));
      return jsonWithHeaders({ error: "Internal server error" }, 500, cors);
    }
  },
} satisfies ExportedHandler<Env>;
