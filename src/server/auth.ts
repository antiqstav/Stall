import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Role, } from "@/domain/constants";
import type { SessionUser } from "@/domain/types";
import { getConfig } from "./config";
import { newId, now, nowIso, one, run } from "./db";
import { unauthorized } from "./errors";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = "stall_session";

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  // Always do the work so timing doesn't reveal whether an account exists.
  const parts = (stored ?? "").split("$");
  const valid = parts.length === 6 && parts[0] === "scrypt";
  const salt = valid ? Buffer.from(parts[4], "base64") : randomBytes(16);
  const expected = valid ? Buffer.from(parts[5], "base64") : randomBytes(32);
  const opts = valid ? { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), maxmem: SCRYPT.maxmem } : SCRYPT;
  const key = await scrypt(password.normalize("NFKC"), salt, expected.length, opts);
  return valid && timingSafeEqual(key, expected);
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

type UserRow = {
  id: string;
  display_name: string;
  avatar_hue: number;
  role: Role;
  is_demo: number;
  email: string | null;
};

export function toSessionUser(r: UserRow): SessionUser {
  return { id: r.id, displayName: r.display_name, avatarHue: r.avatar_hue, role: r.role, isDemo: !!r.is_demo, email: r.email };
}

export function createSession(userId: string): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("base64url");
  const created = now();
  const expiresAt = new Date(created.getTime() + getConfig().sessionDays * 86_400_000);
  run(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
    hashToken(token),
    userId,
    created.toISOString(),
    expiresAt.toISOString(),
    created.toISOString(),
  );
  return { token, expiresAt };
}

export function destroySession(token: string | null) {
  if (token) run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
}

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function sessionCookie(token: string, expiresAt: Date): string {
  const secure = getConfig().secureCookies ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}
export function clearSessionCookie(): string {
  const secure = getConfig().secureCookies ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export type AuthState = { user: SessionUser | null; expired: boolean; token: string | null };

/** Resolve the signed-in user from the session cookie. Slides expiry once a day. */
export function getAuth(req: Request): AuthState {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return { user: null, expired: false, token: null };
  const row = one<UserRow & { expires_at: string; last_seen_at: string; deleted_at: string | null }>(
    `SELECT u.id, u.display_name, u.avatar_hue, u.role, u.is_demo, u.email, u.deleted_at, s.expires_at, s.last_seen_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    hashToken(token),
  );
  if (!row || row.deleted_at) return { user: null, expired: true, token };
  const t = now();
  if (Date.parse(row.expires_at) <= t.getTime()) {
    destroySession(token);
    return { user: null, expired: true, token };
  }
  if (t.getTime() - Date.parse(row.last_seen_at) > 86_400_000) {
    const exp = new Date(t.getTime() + getConfig().sessionDays * 86_400_000).toISOString();
    run("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?", t.toISOString(), exp, hashToken(token));
  }
  return { user: toSessionUser(row), expired: false, token };
}

export function requireUser(req: Request): SessionUser {
  const { user, expired } = getAuth(req);
  if (!user) {
    const err = unauthorized();
    if (expired) {
      err.code = "session_expired";
      err.message = "Your session expired. Please sign in again.";
    }
    throw err;
  }
  return user;
}

export function createUser(input: {
  email: string | null;
  passwordHash: string | null;
  displayName: string;
  role?: Role;
  isDemo?: boolean;
  isSample?: boolean;
  id?: string;
}): string {
  const id = input.id ?? newId();
  const t = nowIso();
  run(
    `INSERT INTO users (id, email, password_hash, display_name, avatar_hue, role, is_demo, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.email,
    input.passwordHash,
    input.displayName,
    Math.floor(Math.random() * 360),
    input.role ?? "member",
    input.isDemo ? 1 : 0,
    input.isSample ? 1 : 0,
    t,
    t,
  );
  return id;
}
