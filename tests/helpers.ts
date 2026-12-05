import { closeDbForTests, getDb, setClockForTests } from "@/server/db";
import { resetConfigForTests } from "@/server/config";
import { resetBootForTests } from "@/server/http";
import { createSession, createUser, toSessionUser } from "@/server/auth";
import type { SessionUser } from "@/domain/types";

export const ORIGIN = "http://localhost:3000";

/** Fresh in-memory database in connected mode (no sample data). */
export function freshDb(mode: "connected" | "demo" = "connected") {
  closeDbForTests();
  process.env.STALL_MODE = mode;
  process.env.DATABASE_PATH = ":memory:";
  resetConfigForTests();
  resetBootForTests();
  setClockForTests(null);
  return getDb();
}

export function makeUser(name = "Tester", role: "member" | "moderator" = "member"): SessionUser & { cookie: string } {
  const id = createUser({ email: `${name.toLowerCase().replace(/\W/g, "")}${Math.random().toString(36).slice(2, 6)}@example.test`, passwordHash: null, displayName: name, role });
  const row = getDb().prepare("SELECT id, display_name, avatar_hue, role, is_demo, email FROM users WHERE id = ?").get(id) as Parameters<typeof toSessionUser>[0];
  const { token } = createSession(id);
  return { ...toSessionUser(row), cookie: `stall_session=${token}` };
}

export function req(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { host: "localhost:3000" };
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

let n = 0;
export const rid = () => `req-${Date.now().toString(36)}-${(n++).toString(36)}`;

export function baseBathroom(overrides: Record<string, unknown> = {}) {
  return {
    clientRequestId: rid(),
    venue: { name: "Test Café", category: "cafe", lat: 40.7128, lng: -74.006, timezone: "America/New_York" },
    bathroom: { accessMethod: "no_code" },
    ...overrides,
  };
}
