import { all, closeDbForTests, one, setClockForTests } from "@/server/db";
import { resetConfigForTests } from "@/server/config";
import { resetBootForTests } from "@/server/http";
import { createSession, createUser, toSessionUser } from "@/server/auth";
import type { SessionUser } from "@/domain/types";

export const ORIGIN = "http://localhost:3000";
export { all, one };

/**
 * Fresh in-memory Postgres (PGlite) with the real migrations. Auth uses local
 * sessions: Supabase's own sign-in isn't reachable from tests, so these cover
 * everything after "who is this user".
 */
export async function freshDb(mode: "connected" | "demo" = "connected") {
  await closeDbForTests();
  process.env.STALL_MODE = mode;
  process.env.PGLITE_DIR = ":memory:";
  process.env.STALL_AUTH = "local";
  delete process.env.DATABASE_URL;
  resetConfigForTests();
  resetBootForTests();
  setClockForTests(null);
  await one("SELECT 1"); // open + migrate
}

export async function makeUser(name = "Tester", role: "member" | "moderator" = "member"): Promise<SessionUser & { cookie: string }> {
  const id = await createUser({ email: `${name.toLowerCase().replace(/\W/g, "")}${Math.random().toString(36).slice(2, 6)}@example.test`, displayName: name, role });
  const row = (await one<Parameters<typeof toSessionUser>[0]>("SELECT id, display_name, avatar_hue, role, is_demo, email FROM users WHERE id = ?", id))!;
  const { token } = await createSession(id);
  return { ...toSessionUser(row), cookie: `stall_session=${token}` };
}

export function req(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string; origin?: string | null; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { host: "localhost:3000", ...init.headers };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.cookie) headers.cookie = init.cookie;
  if (init.origin !== null && init.method && init.method !== "GET") headers.origin = init.origin ?? ORIGIN;
  return new Request(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

export const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

export const rid = () => `req-${Math.random().toString(36).slice(2)}`;

export function baseBathroom(overrides: Record<string, unknown> = {}) {
  return {
    clientRequestId: rid(),
    venue: { name: "Test Café", category: "cafe", lat: 40.7128, lng: -74.006, timezone: "America/New_York" },
    bathroom: { accessMethod: "no_code" },
    ...overrides,
  };
}
