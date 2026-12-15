import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  timingSafeEqualStr,
  randomHex,
} from "./auth";
import { sanitizeFtsQuery } from "./db";
import worker from "./index";

function createMockEnv() {
  const noopRun = async () => ({ success: true, meta: {} });
  const mockStmt = {
    bind: (..._args: unknown[]) => mockStmt,
    first: async () => null,
    all: async () => ({ results: [], success: true, meta: {} }),
    run: noopRun,
  };
  const mockDb = {
    prepare: (_sql: string) => mockStmt,
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
    dump: async () => new ArrayBuffer(0),
  } as unknown as D1Database;

  return {
    DB: mockDb,
    ALLOWED_ORIGIN: "https://od-lagna.pages.dev",
    GITHUB_REPO: "PixelStarForge/Od-Lagna",
    AUTH_PEPPER: "test-pepper-secret",
    EXPORT_SECRET: "test-export-secret",
    TURNSTILE_SECRET: "",
    GITHUB_DISPATCH_TOKEN: "",
  } as unknown as Env;
}

const mockCtx = {
  waitUntil: (_p: Promise<unknown>) => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function runTests() {
  console.log("Running worker/src/worker.test.ts...");

  // 1. WebCrypto password hashing & verification
  const salt = randomHex(16);
  const hash = await hashPassword("correct-horse-battery", salt, "pepper-1");
  assert.equal(await verifyPassword("correct-horse-battery", salt, hash, "pepper-1"), true);
  assert.equal(await verifyPassword("wrong-password", salt, hash, "pepper-1"), false);
  assert.equal(await verifyPassword("correct-horse-battery", salt, hash, "pepper-2"), false);
  console.log("✓ PBKDF2 + HMAC pepper password verification passed");

  // 2. Constant-time comparison
  assert.equal(await timingSafeEqualStr("abc", "abc"), true);
  assert.equal(await timingSafeEqualStr("abc", "abd"), false);
  assert.equal(await timingSafeEqualStr("abc", "abcd"), false);
  console.log("✓ timingSafeEqualStr passed");

  // 3. FTS5 query sanitization
  assert.equal(sanitizeFtsQuery(`Subaru's "authority" OR (test*)`), `"Subaru"* "s"* "authority"* "OR"* "test"*`);
  assert.equal(sanitizeFtsQuery("   !!!   "), "");
  console.log("✓ sanitizeFtsQuery passed");

  // 4. Health & CORS checks
  const env = createMockEnv();
  const healthRes = await worker.fetch(
    new Request("https://api.example.com/api/health", {
      headers: { Origin: "https://od-lagna.pages.dev" },
    }),
    env,
    mockCtx
  );
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get("Access-Control-Allow-Origin"), "https://od-lagna.pages.dev");

  const badOriginRes = await worker.fetch(
    new Request("https://api.example.com/api/health", {
      headers: { Origin: "https://evil.example.com" },
    }),
    env,
    mockCtx
  );
  assert.equal(badOriginRes.headers.get("Access-Control-Allow-Origin"), null);
  console.log("✓ Health & CORS origin filtering passed");

  // 5. Auth boundary enforcement
  const unauthAdmin = await worker.fetch(
    new Request("https://api.example.com/api/admin/me"),
    env,
    mockCtx
  );
  assert.equal(unauthAdmin.status, 401);

  const unauthPost = await worker.fetch(
    new Request("https://api.example.com/api/admin/qna", {
      method: "POST",
      body: JSON.stringify({ question: "x", answer: "y" }),
    }),
    env,
    mockCtx
  );
  assert.equal(unauthPost.status, 401);

  const unauthExport = await worker.fetch(
    new Request("https://api.example.com/api/export/dirty", {
      headers: { Authorization: "Bearer wrong-secret" },
    }),
    env,
    mockCtx
  );
  assert.equal(unauthExport.status, 401);

  const authExport = await worker.fetch(
    new Request("https://api.example.com/api/export/dirty", {
      headers: { Authorization: "Bearer test-export-secret" },
    }),
    env,
    mockCtx
  );
  assert.equal(authExport.status, 200);

  for (const protectedPath of [
    "/api/admin/characters",
    "/api/admin/twitter-stories",
    "/api/admin/supplements/if-pride",
    "/api/admin/constellations",
    "/api/admin/config/reading_guide",
    "/api/admin/timeline-eras/modern-era",
    "/api/admin/timeline-ifs/if-pride",
  ]) {
    const res = await worker.fetch(
      new Request(`https://api.example.com${protectedPath}`, { method: "PUT" }),
      env,
      mockCtx
    );
    assert.equal(res.status, 401, `Expected 401 on unauthenticated PUT ${protectedPath}`);
  }

  const recentRes = await worker.fetch(
    new Request("https://api.example.com/api/recent-edits"),
    env,
    mockCtx
  );
  assert.equal(recentRes.status, 200);
  const recentJson = (await recentRes.json()) as Record<string, unknown>;
  assert.ok(Array.isArray(recentJson.characters), "recent-edits includes characters");
  assert.ok(Array.isArray(recentJson.twitterStories), "recent-edits includes twitterStories");
  assert.ok(Array.isArray(recentJson.supplements), "recent-edits includes supplements");
  console.log("✓ Admin & Export auth boundary enforcement passed");

  // 6. Fail-closed Turnstile + cookie-only SameSite=Lax prod login + CSRF origin check
  const prodNoSecretRes = await worker.fetch(
    new Request("https://api.example.com/api/admin/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://od-lagna.pages.dev",
      },
      body: JSON.stringify({ username: "Yorna", password: "wrong" }),
    }),
    env,
    mockCtx
  );
  assert.equal(
    prodNoSecretRes.status,
    503,
    "Production login without TURNSTILE_SECRET must fail closed with 503"
  );

  const localNoSecretRes = await worker.fetch(
    new Request("http://127.0.0.1:8787/api/admin/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({ username: "Yorna", password: "wrong" }),
    }),
    env,
    mockCtx
  );
  assert.equal(
    localNoSecretRes.status,
    401,
    "Local dev without TURNSTILE_SECRET reaches credential check instead of 503"
  );

  // Mock DB with real admin hash & session store for cookie/bearer tests
  const adminSalt = randomHex(16);
  const adminHash = await hashPassword("secret-pass", adminSalt, "test-pepper-secret");
  const sessions = new Map<string, { id: string; username: string; display_name: string; role: "owner" | "editor" }>();
  const adminRow = {
    id: "admin-1",
    username: "Yorna",
    display_name: "Yorna Mishigure",
    password_hash: adminHash,
    salt: adminSalt,
    role: "owner" as const,
    active: 1,
  };
  const statefulDb = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => ({
        first: async () => {
          if (sql.includes("FROM admins WHERE LOWER")) {
            return String(args[0]).toLowerCase() === "yorna" ? adminRow : null;
          }
          if (sql.includes("FROM admins WHERE id =")) {
            return String(args[0]) === adminRow.id ? adminRow : null;
          }
          if (sql.includes("FROM admin_sessions")) {
            return sessions.get(String(args[0])) ?? null;
          }
          return null;
        },
        all: async () => ({ results: [], success: true, meta: {} }),
        run: async () => {
          if (sql.includes("INSERT INTO admin_sessions")) {
            sessions.set(String(args[0]), adminRow);
          } else if (sql.includes("DELETE FROM admin_sessions WHERE token_hash")) {
            sessions.delete(String(args[0]));
          }
          return { success: true, meta: {} };
        },
      }),
      first: async () => null,
      all: async () => ({ results: [], success: true, meta: {} }),
      run: async () => ({ success: true, meta: {} }),
    }),
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
    dump: async () => new ArrayBuffer(0),
  } as unknown as D1Database;

  const prodEnv = {
    ...env,
    DB: statefulDb,
    TURNSTILE_SECRET: "secret-key",
  } as unknown as Env;

  // With TURNSTILE_SECRET set and missing token -> 403
  const missingTurnstileRes = await worker.fetch(
    new Request("https://api.example.com/api/admin/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://od-lagna.pages.dev",
      },
      body: JSON.stringify({ username: "Yorna", password: "secret-pass" }),
    }),
    prodEnv,
    mockCtx
  );
  assert.equal(missingTurnstileRes.status, 403);

  // Successful login with local dev DB -> cookie SameSite=Lax, HTTPS prod omits token in JSON
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({
      success: true,
      action: "admin_login",
      hostname: "od-lagna.pages.dev",
    })) as typeof fetch;

  try {
    const prodLoginRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({
          username: "Yorna",
          password: "secret-pass",
          turnstileToken: "valid-turnstile-token",
        }),
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(prodLoginRes.status, 200);
    const setCookie = prodLoginRes.headers.get("Set-Cookie") || "";
    assert.ok(setCookie.includes("HttpOnly"), "Cookie must be HttpOnly");
    assert.ok(setCookie.includes("Secure"), "HTTPS cookie must be Secure");
    assert.ok(setCookie.includes("SameSite=Lax"), "Cookie must use SameSite=Lax");
    assert.ok(!setCookie.includes("SameSite=None"), "Cookie must not use SameSite=None");

    const loginBody = (await prodLoginRes.json()) as { admin?: { username: string }; token?: string };
    assert.equal(loginBody.admin?.username, "Yorna");
    assert.equal(loginBody.token, undefined, "Production web login JSON must omit raw bearer token");

    const cookiePair = setCookie.split(";")[0];

    // Cookie auth works on /api/admin/me without Bearer header
    const meRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/me", {
        headers: { Cookie: cookiePair },
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(meRes.status, 200);

    // Cookie-authenticated state mutation from disallowed Origin fails closed (403)
    const evilMutationRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/publish", {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          Origin: "https://evil.example.com",
        },
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(evilMutationRes.status, 403);

    // Change password rejects wrong current password & short password, accepts valid rotation
    const badCurrPassRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({
          currentPassword: "wrong-password",
          newPassword: "much-stronger-password",
        }),
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(badCurrPassRes.status, 401);

    const shortPassRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({
          currentPassword: "secret-pass",
          newPassword: "short",
        }),
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(shortPassRes.status, 400);

    const changePassRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({
          currentPassword: "secret-pass",
          newPassword: "much-stronger-password",
        }),
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(changePassRes.status, 200);

    // Owner-only guard on restore/publish + undo create + constellation_star restore
    let activeRole: "owner" | "editor" = "editor";
    let lastSqlExecuted = "";
    const roleDb = {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => ({
          first: async () => {
            if (sql.includes("FROM admin_sessions")) {
              return sessions.has(String(args[0])) ? { ...adminRow, role: activeRole } : null;
            }
            if (sql.includes("FROM audit_log WHERE id = ?")) {
              const id = Number(args[0]);
              if (id === 10) {
                return {
                  id: 10,
                  target_type: "qna",
                  target_id: "9999",
                  action: "create",
                  before_json: null,
                  after_json: JSON.stringify({ id: "9999", arc: "arc-1" }),
                };
              }
              if (id === 11) {
                return {
                  id: 11,
                  target_type: "constellation_star",
                  target_id: "star-1",
                  action: "update",
                  before_json: JSON.stringify({
                    star: { id: "star-1", name: "Original Star" },
                    characterStar: null,
                  }),
                  after_json: JSON.stringify({ star: { id: "star-1", name: "Bad Edit" } }),
                };
              }
            }
            if (sql.includes("constellation_data WHERE key = 'stars'")) {
              return { data_json: JSON.stringify([{ id: "star-1", name: "Bad Edit" }]) };
            }
            return null;
          },
          all: async () => ({ results: [], success: true, meta: {} }),
          run: async () => {
            lastSqlExecuted = sql;
            return { success: true, meta: {} };
          },
        }),
        first: async () => null,
        all: async () => ({ results: [], success: true, meta: {} }),
        run: async () => ({ success: true, meta: {} }),
      }),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
      dump: async () => new ArrayBuffer(0),
    } as unknown as D1Database;

    const roleEnv = { ...prodEnv, DB: roleDb } as unknown as Env;

    const editorRestoreRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/restore/10", {
        method: "POST",
        headers: { Cookie: cookiePair, Origin: "https://od-lagna.pages.dev" },
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(editorRestoreRes.status, 403, "Editors must not restore history");

    const editorPublishRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/publish", {
        method: "POST",
        headers: { Cookie: cookiePair, Origin: "https://od-lagna.pages.dev" },
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(editorPublishRes.status, 403, "Editors must not publish shards");

    activeRole = "owner";
    const ownerUndoCreateRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/restore/10", {
        method: "POST",
        headers: { Cookie: cookiePair, Origin: "https://od-lagna.pages.dev" },
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(ownerUndoCreateRes.status, 200, "Owner can undo unwanted creation via soft-delete");
    assert.ok(lastSqlExecuted.includes("INSERT INTO audit_log"));

    const ownerRestoreStarRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/restore/11", {
        method: "POST",
        headers: { Cookie: cookiePair, Origin: "https://od-lagna.pages.dev" },
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(ownerRestoreStarRes.status, 200, "Owner can restore constellation_star snapshots");

    // Export shard key parsing does not split numbered arcs like qna-arc-5
    let queriedArc: string | null = null;
    const exportDb = {
      prepare: (_sql: string) => ({
        bind: (...args: unknown[]) => ({
          first: async () => null,
          all: async () => {
            queriedArc = String(args[0]);
            return { results: [], success: true, meta: {} };
          },
          run: async () => ({ success: true, meta: {} }),
        }),
        first: async () => null,
        all: async () => ({ results: [], success: true, meta: {} }),
        run: async () => ({ success: true, meta: {} }),
      }),
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
      dump: async () => new ArrayBuffer(0),
    } as unknown as D1Database;
    const expArc5 = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/export/shard/qna-arc-5", {
        headers: { Authorization: "Bearer test-export-secret" },
      }),
      { ...prodEnv, DB: exportDb } as unknown as Env,
      mockCtx
    );
    assert.equal(expArc5.status, 200);
    assert.equal(queriedArc, "arc-5", "qna-arc-5 must query full arc slug 'arc-5'");

    // Owner-only contributors update + multi-platform link normalization
    const sampleContributors = [
      {
        username: "Yorna",
        description: "Archive owner",
        links: [
          { platform: "Reddit", handle: "u/yorna", url: "https://www.reddit.com/user/yorna" },
          { platform: "Twitter / X", handle: "@yorna", url: "https://x.com/yorna" },
        ],
      },
    ];
    activeRole = "editor";
    const editorContribRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/config/contributors", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify(sampleContributors),
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(editorContribRes.status, 403, "Editors must not modify contributors");

    activeRole = "owner";
    const ownerContribRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/config/contributors", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify(sampleContributors),
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(ownerContribRes.status, 200);
    const ownerContribJson = (await ownerContribRes.json()) as {
      value?: Array<{ platform?: string; url?: string; links?: Array<{ platform: string }> }>;
    };
    assert.equal(ownerContribJson.value?.[0]?.platform, "Reddit");
    assert.equal(ownerContribJson.value?.[0]?.links?.length, 2);

    // Power System endpoints: unauthenticated GET rejected, authenticated export + validation checked
    const psExportRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/export/shard/power-system", {
        headers: { Authorization: "Bearer test-export-secret" },
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(psExportRes.status, 200);
    const psExportJson = (await psExportRes.json()) as {
      categories?: unknown[];
      entries?: unknown[];
    };
    assert.ok(Array.isArray(psExportJson.categories), "Export must include categories");
    assert.ok(Array.isArray(psExportJson.entries), "Export must include entries");

    const psInvalidCatRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/power-system/category/not-a-category", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({}),
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(psInvalidCatRes.status, 400, "Invalid power-system category slug must return 400");

    const psBadEntryRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/power-system/entry", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
        body: JSON.stringify({ id: "Bad ID", category: "magic" }),
      }),
      roleEnv,
      mockCtx
    );
    assert.equal(psBadEntryRes.status, 400, "Malformed power-system entry must fail Zod validation");

    // Cookie-only logout revokes session in D1
    const logoutRes = await worker.fetch(
      new Request("https://od-lagna.pages.dev/api/admin/logout", {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          Origin: "https://od-lagna.pages.dev",
        },
      }),
      prodEnv,
      mockCtx
    );
    assert.equal(logoutRes.status, 200);
    assert.equal(sessions.size, 0, "Logout must delete cookie-authenticated D1 session");
  } finally {
    globalThis.fetch = origFetch;
  }
  console.log("✓ Fail-closed Turnstile, SameSite=Lax HttpOnly cookie, and CSRF checks passed");

  console.log("\n🎉 ALL WORKER TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
