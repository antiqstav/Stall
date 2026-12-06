import "server-only";
import { createHash } from "node:crypto";
import { one, run } from "./db";
import { tooMany } from "./errors";

/**
 * Fixed-window limiter stored in Postgres, so limits hold across server
 * instances and restarts (serverless included).
 */
export const LIMITS = {
  auth: { max: 10, windowMs: 10 * 60_000 },
  search: { max: 60, windowMs: 60_000 },
  createBathroom: { max: 20, windowMs: 60 * 60_000 },
  edit: { max: 40, windowMs: 60 * 60_000 },
  code: { max: 30, windowMs: 60 * 60_000 },
  verify: { max: 60, windowMs: 60 * 60_000 },
  checkin: { max: 30, windowMs: 60 * 60_000 },
  review: { max: 30, windowMs: 60 * 60_000 },
  report: { max: 30, windowMs: 60 * 60_000 },
  save: { max: 200, windowMs: 60 * 60_000 },
  needPing: { max: 60, windowMs: 60 * 60_000 },
  demoReset: { max: 10, windowMs: 60 * 60_000 },
} as const;

let lastSweep = 0;

export async function rateLimit(kind: keyof typeof LIMITS, key: string) {
  if (process.env.STALL_DISABLE_RATE_LIMIT === "1") return;
  const { max, windowMs } = LIMITS[kind];
  const t = Date.now();
  const windowStart = Math.floor(t / windowMs) * windowMs;
  const row = await one<{ count: number }>(
    `INSERT INTO rate_limits (bucket, key, window_start, count) VALUES (?, ?, ?, 1)
     ON CONFLICT (bucket, key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    kind,
    key,
    windowStart,
  );
  if (t - lastSweep > 10 * 60_000) {
    lastSweep = t;
    await run("DELETE FROM rate_limits WHERE window_start < ?", t - 2 * 60 * 60_000);
  }
  if ((row?.count ?? 0) > max) throw tooMany(Math.ceil((windowStart + windowMs - t) / 1000));
}

/**
 * Hashed client address so raw IPs never sit in the database or logs.
 * Trusts X-Forwarded-For: deploy behind a proxy that overwrites it (Vercel does).
 */
export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}
