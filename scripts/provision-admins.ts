import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { hashPassword, randomHex } from "../worker/src/crypto";

/**
 * Generates SQL to provision admin accounts hashed via the Worker's exact
 * HMAC-SHA256 + PBKDF2(10k) algorithm.
 * Env vars:
 *   AUTH_PEPPER     (required, must match Worker secret)
 *   ADMIN_USERS     (optional comma-separated list, defaults to admin1..admin9)
 *   ADMIN_PASSWORD  (optional shared password; omit to generate unique random passwords)
 *   ADMIN_OWNER     (optional username to grant 'owner' role, defaults to first user)
 *   ADMIN_CLEAN_OLD (optional "true" to delete previous admin rows + sessions first)
 */
async function main() {
  const pepper = process.env.AUTH_PEPPER;
  if (!pepper) {
    console.error("Error: set AUTH_PEPPER env var (must match Worker secret AUTH_PEPPER).");
    process.exit(1);
  }

  const usersEnv = (process.env.ADMIN_USERS || "").trim();
  const usernames = usersEnv
    ? usersEnv.split(",").map((s) => s.trim()).filter(Boolean)
    : Array.from({ length: 9 }, (_, i) => `admin${i + 1}`);

  const ownerName = (process.env.ADMIN_OWNER || usernames[0] || "").toLowerCase();
  const fixedPassword = process.env.ADMIN_PASSWORD || "";

  const sqlLines: string[] = [];
  if (process.env.ADMIN_CLEAN_OLD === "true") {
    sqlLines.push("DELETE FROM admin_sessions;");
    sqlLines.push("DELETE FROM admins;");
  }

  const creds: Array<{ username: string; role: string; password: string }> = [];

  for (const username of usernames) {
    const id = username.toLowerCase();
    const role = id === ownerName ? "owner" : "editor";
    const password = fixedPassword || crypto.randomBytes(15).toString("base64url");
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt, pepper);
    const safeUser = username.replace(/'/g, "''");
    const safeId = id.replace(/'/g, "''");

    sqlLines.push(
      `INSERT INTO admins (id, username, display_name, password_hash, salt, role, active) VALUES ('${safeId}', '${safeUser}', '${safeUser}', '${hash}', '${salt}', '${role}', 1) ON CONFLICT(id) DO UPDATE SET username = excluded.username, display_name = excluded.display_name, password_hash = excluded.password_hash, salt = excluded.salt, role = excluded.role, active = 1, updated_at = datetime('now');`
    );
    creds.push({ username, role, password });
  }

  const outDir = path.resolve(__dirname, "..", ".cache");
  fs.mkdirSync(outDir, { recursive: true });
  const sqlPath = path.join(outDir, "admins.sql");
  fs.writeFileSync(sqlPath, sqlLines.join("\n") + "\n", "utf-8");

  console.log(`✓ Wrote ${usernames.length} hashed admin records to .cache/admins.sql`);
  if (!fixedPassword) {
    for (const c of creds) {
      console.log(`  ${c.username} (${c.role}): ${c.password}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
