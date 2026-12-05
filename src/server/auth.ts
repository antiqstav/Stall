import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@/domain/constants";
import type { SessionUser } from "@/domain/types";
import { getConfig } from "./config";
import { newId, now, nowIso, one, run } from "./db";
import { AppError, unauthorized } from "./errors";
import { log } from "./log";

/**
 * Two ways to be signed in:
 *  - "supabase" (connected mode): Supabase Auth owns emails, passwords,
 *    verification and resets. Its session lives in cookies that the browser
 *    client sets; here we verify it and link it to a Stall profile row.
 *  - "local" (demo mode and tests): an opaque session token for the shared
 *    demo personas. Never used for real accounts.
 */

export const SESSION_COOKIE = "stall_session";

/* ---------------- Per-request context (cookies to set on the response) ---------------- */

type RequestCtx = { req: Request; setCookies: string[]; auth?: Promise<AuthState> };
const requestStore = new AsyncLocalStorage<RequestCtx>();

export function withRequestContext<T>(req: Request, fn: () => Promise<T>) {
  const ctx: RequestCtx = { req, setCookies: [] };
  return { ctx, result: requestStore.run(ctx, fn) };
}

export function readCookies(req: Request): { name: string; value: string }[] {
  const header = req.headers.get("cookie");
  if (!header) return [];
  return header
    .split(";")
    .map((part) => {
      const idx = part.indexOf("=");
      if (idx < 0) return null;
      const raw = part.slice(idx + 1).trim();
      let value = raw;
      try {
        value = decodeURIComponent(raw);
      } catch {
        /* keep raw */
      }
      return { name: part.slice(0, idx).trim(), value };
    })
    .filter((c): c is { name: string; value: string } => !!c && !!c.name);
}

export function readCookie(req: Request, name: string): string | null {
  return readCookies(req).find((c) => c.name === name)?.value ?? null;
}

type CookieOptions = { path?: string; maxAge?: number; expires?: Date; httpOnly?: boolean; sameSite?: string | boolean; secure?: boolean; domain?: string };
export function serializeCookie(name: string, value: string, o: CookieOptions = {}) {
  let s = `${name}=${encodeURIComponent(value)}; Path=${o.path ?? "/"}`;
  if (o.maxAge != null) s += `; Max-Age=${Math.floor(o.maxAge)}`;
  if (o.expires) s += `; Expires=${o.expires.toUTCString()}`;
  if (o.domain) s += `; Domain=${o.domain}`;
  if (o.httpOnly) s += "; HttpOnly";
  const same = o.sameSite === true ? "Strict" : typeof o.sameSite === "string" ? o.sameSite[0].toUpperCase() + o.sameSite.slice(1) : "Lax";
  s += `; SameSite=${same}`;
  if (o.secure ?? getConfig().secureCookies) s += "; Secure";
  return s;
}

function queueCookie(header: string) {
  requestStore.getStore()?.setCookies.push(header);
}

/* ---------------- Profiles ---------------- */

type UserRow = { id: string; display_name: string; avatar_hue: number; role: Role; is_demo: number; email: string | null; email_verified_at?: string | null; deleted_at?: string | null };
const USER_COLS = "id, display_name, avatar_hue, role, is_demo, email, email_verified_at, deleted_at";

export function toSessionUser(r: UserRow): SessionUser {
  return { id: r.id, displayName: r.display_name, avatarHue: r.avatar_hue, role: r.role, isDemo: !!r.is_demo, email: r.email, emailVerified: !!r.email_verified_at };
}

export function cleanDisplayName(raw: unknown, email: string | null): string {
  const fromMeta = typeof raw === "string" ? raw.replace(/[\p{C}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (fromMeta) return fromMeta;
  const local = (email ?? "").split("@")[0].replace(/[^\p{L}\p{N}._-]/gu, "").slice(0, 40);
  return local || "Member";
}

export async function createUser(input: {
  email: string | null;
  displayName: string;
  role?: Role;
  isDemo?: boolean;
  isSample?: boolean;
  id?: string;
}): Promise<string> {
  const id = input.id ?? newId();
  const t = nowIso();
  await run(
    `INSERT INTO users (id, email, display_name, avatar_hue, role, is_demo, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.email,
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

/** Finds or creates the Stall profile for a verified Supabase identity. */
async function ensureProfile(id: string, email: string | null, meta: Record<string, unknown> | undefined): Promise<UserRow | null> {
  let row = await one<UserRow>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, id);
  if (!row) {
    const t = nowIso();
    await run(
      `INSERT INTO users (id, email, display_name, avatar_hue, role, is_demo, is_sample, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'member', 0, 0, ?, ?) ON CONFLICT DO NOTHING`,
      id,
      email,
      cleanDisplayName(meta?.display_name, email),
      Math.floor(Math.random() * 360),
      t,
      t,
    );
    row = await one<UserRow>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, id);
    if (!row) throw new AppError(409, "profile_conflict", "That email is already linked to another Stall profile.");
  }
  if (row.deleted_at) return null;
  if (email && row.email !== email) {
    // A new address isn't verified until its own link is opened.
    await run("UPDATE users SET email = ?, email_verified_at = NULL, updated_at = ? WHERE id = ?", email, nowIso(), id);
    row.email = email;
    row.email_verified_at = null;
  }
  return row;
}

/* ---------------- Supabase ---------------- */

async function supabaseServerClient(req: Request) {
  const cfg = getConfig();
  if (!cfg.supabase) throw new Error("Supabase is not configured.");
  const { createServerClient } = await import("@supabase/ssr");
  return createServerClient(cfg.supabase.url, cfg.supabase.publishableKey, {
    cookies: {
      getAll: () => readCookies(req),
      setAll: (list) => {
        for (const c of list) queueCookie(serializeCookie(c.name, c.value, c.options as CookieOptions));
      },
    },
  });
}

async function supabaseAuth(req: Request): Promise<AuthState> {
  const hasSession = readCookies(req).some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  if (!hasSession) return { user: null, expired: false };
  const supabase = await supabaseServerClient(req);
  // Verifies the JWT (locally with asymmetric keys, otherwise via Supabase) and refreshes it if needed.
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { user: null, expired: true };
  const row = await ensureProfile(claims.sub, (claims.email as string | undefined) ?? null, claims.user_metadata as Record<string, unknown> | undefined);
  return row ? { user: toSessionUser(row), expired: false } : { user: null, expired: true };
}

export async function supabaseSignOut(req: Request) {
  const supabase = await supabaseServerClient(req);
  await supabase.auth.signOut({ scope: "local" });
}

/** Deletes the Supabase identity (email + password). Needs SUPABASE_SECRET_KEY. */
export async function deleteAuthIdentity(userId: string) {
  const cfg = getConfig();
  if (cfg.auth !== "supabase") return;
  if (!cfg.supabase?.secretKey) throw new AppError(503, "not_configured", "Account deletion isn't set up on this server yet. Contact the site owner.");
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(cfg.supabase.url, cfg.supabase.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error && error.status !== 404) {
    log.error("auth_delete_failed", error);
    throw new AppError(502, "auth_delete_failed", "We couldn't finish deleting your sign-in. Nothing was removed — please try again.");
  }
}

/* ---------------- Local sessions (demo personas, tests) ---------------- */

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const created = now();
  const expiresAt = new Date(created.getTime() + getConfig().sessionDays * 86_400_000);
  await run(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
    hashToken(token),
    userId,
    created.toISOString(),
    expiresAt.toISOString(),
    created.toISOString(),
  );
  return { token, expiresAt };
}

export async function destroySession(token: string | null) {
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
}

export function sessionCookie(token: string, expiresAt: Date): string {
  return serializeCookie(SESSION_COOKIE, token, { httpOnly: true, expires: expiresAt });
}
export function clearSessionCookie(): string {
  return serializeCookie(SESSION_COOKIE, "", { httpOnly: true, maxAge: 0 });
}

async function localAuth(req: Request): Promise<AuthState> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return { user: null, expired: false };
  const row = await one<UserRow & { expires_at: string; last_seen_at: string }>(
    `SELECT u.id, u.display_name, u.avatar_hue, u.role, u.is_demo, u.email, u.email_verified_at, u.deleted_at, s.expires_at, s.last_seen_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    hashToken(token),
  );
  if (!row || row.deleted_at) return { user: null, expired: true };
  const t = now();
  if (Date.parse(row.expires_at) <= t.getTime()) {
    await destroySession(token);
    return { user: null, expired: true };
  }
  if (t.getTime() - Date.parse(row.last_seen_at) > 86_400_000) {
    const exp = new Date(t.getTime() + getConfig().sessionDays * 86_400_000).toISOString();
    await run("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?", t.toISOString(), exp, hashToken(token));
  }
  return { user: toSessionUser(row), expired: false };
}

/* ---------------- Public API ---------------- */

export type AuthState = { user: SessionUser | null; expired: boolean };

/** Resolves the signed-in user once per request. */
export function getAuth(req: Request): Promise<AuthState> {
  const ctx = requestStore.getStore();
  if (ctx?.req === req && ctx.auth) return ctx.auth;
  // Demo persona cookies always work in demo mode; Supabase sessions in connected mode.
  const p = getConfig().auth === "supabase" ? supabaseAuth(req) : localAuth(req);
  if (ctx?.req === req) ctx.auth = p;
  return p;
}

export async function requireUser(req: Request): Promise<SessionUser> {
  const { user, expired } = await getAuth(req);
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

type EmailOtpType = "signup" | "recovery" | "email_change" | "email" | "invite" | "magiclink";
const OTP_TYPES: EmailOtpType[] = ["signup", "recovery", "email_change", "email", "invite", "magiclink"];

/**
 * Opening a link we emailed proves the person controls that address, so every
 * successful link (sign-up confirmation, verify link, password reset, email
 * change) marks the account verified.
 */
export async function markEmailVerified(userId: string) {
  await run("UPDATE users SET email_verified_at = coalesce(email_verified_at, ?), updated_at = ? WHERE id = ?", nowIso(), nowIso(), userId);
}

type LinkUser = { id: string; email?: string | null; user_metadata?: Record<string, unknown> } | null | undefined;

/** Completes a Supabase email link (PKCE `code`, or `token_hash` + `type`). */
export async function completeEmailLink(
  req: Request,
  p: { code: string | null; tokenHash: string | null; type: string | null },
): Promise<{ ok: boolean; type: string | null }> {
  if (getConfig().auth !== "supabase") return { ok: false, type: null };
  const supabase = await supabaseServerClient(req);
  let user: LinkUser = null;
  let type: string | null = null;
  if (p.code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(p.code);
    if (error) {
      log.info("auth_code_exchange_failed", { status: error.status });
      return { ok: false, type: p.type };
    }
    user = data.user;
    type = p.type;
  } else {
    const otpType = OTP_TYPES.find((t) => t === p.type);
    if (!p.tokenHash || !otpType) return { ok: false, type: null };
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: p.tokenHash, type: otpType });
    if (error) {
      log.info("auth_otp_verify_failed", { status: error.status });
      return { ok: false, type: otpType };
    }
    user = data.user;
    type = otpType;
  }
  if (user?.id) {
    await ensureProfile(user.id, user.email ?? null, user.user_metadata);
    await markEmailVerified(user.id);
  }
  return { ok: true, type };
}
