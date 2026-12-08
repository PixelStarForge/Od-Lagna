import { sha256Hex } from "./crypto";
export {
  hashPassword,
  randomHex,
  sha256Hex,
  timingSafeEqualStr,
  verifyPassword,
} from "./crypto";

const MAX_LOGIN_FAILS = 5;
const LOCK_MINUTES = 15;
export const SESSION_COOKIE = "od_admin_session";
export const SESSION_TTL_HOURS = 24 * 7; // 7 days

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: "owner" | "editor";
}

export interface TurnstileVerifyResult {
  ok: boolean;
  misconfigured?: boolean;
}

export async function verifyTurnstile(options: {
  token: string | undefined;
  ip: string;
  secret?: string;
  isLocalDev: boolean;
  expectedHostnames: Set<string>;
  expectedAction?: string;
}): Promise<TurnstileVerifyResult> {
  const {
    token,
    ip,
    secret,
    isLocalDev,
    expectedHostnames,
    expectedAction = "admin_login",
  } = options;

  if (!secret) {
    // Allow bypassing only in local wrangler/node dev; never fail open in production.
    return isLocalDev ? { ok: true } : { ok: false, misconfigured: true };
  }
  if (typeof token !== "string" || token.length === 0 || token.length > 2048 || expectedHostnames.size === 0) {
    return { ok: false };
  }
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
    };
    if (
      !data.success ||
      (expectedAction && data.action !== expectedAction) ||
      !data.hostname ||
      !expectedHostnames.has(data.hostname)
    ) {
      return { ok: false };
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function isLoginLocked(db: D1Database, key: string): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT fail_count, locked_until FROM login_attempts WHERE key = ?"
    )
    .bind(key)
    .first<{ fail_count: number; locked_until: string | null }>();

  if (!row || !row.locked_until) return false;
  return new Date(row.locked_until).getTime() > Date.now();
}

export async function recordLoginFailure(db: D1Database, key: string): Promise<void> {
  const row = await db
    .prepare("SELECT fail_count FROM login_attempts WHERE key = ?")
    .bind(key)
    .first<{ fail_count: number }>();

  const nextFails = (row?.fail_count ?? 0) + 1;
  const lockedUntil =
    nextFails >= MAX_LOGIN_FAILS
      ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString()
      : null;

  await db
    .prepare(
      `INSERT INTO login_attempts (key, fail_count, locked_until, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         fail_count = excluded.fail_count,
         locked_until = excluded.locked_until,
         updated_at = datetime('now')`
    )
    .bind(key, nextFails, lockedUntil)
    .run();
}

export async function clearLoginAttempts(db: D1Database, key: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run();
}

export function extractSessionToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookie = request.headers.get("Cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export async function requireAdmin(
  request: Request,
  db: D1Database
): Promise<AdminUser | null> {
  const token = extractSessionToken(request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT a.id, a.username, a.display_name, a.role
       FROM admin_sessions s
       JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?
         AND a.active = 1
         AND s.expires_at > datetime('now')`
    )
    .bind(tokenHash)
    .first<{
      id: string;
      username: string;
      display_name: string;
      role: "owner" | "editor";
    }>();

  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
  };
}
