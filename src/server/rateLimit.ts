import "server-only";
import { createHash } from "node:crypto";
import { tooMany } from "./errors";

/**
 * In-memory sliding-window limiter. Adequate for a single server process; a
 * multi-instance deployment needs a shared store (documented in README).
 */
const buckets = new Map<string, number[]>();

export const LIMITS = {
  auth: { max: 10, windowMs: 10 * 60_000 },
  search: { max: 60, windowMs: 60_000 },
  createBathroom: { max: 20, windowMs: 60 * 60_000 },
  edit: { max: 40, windowMs: 60 * 60_000 },
  code: { max: 30, windowMs: 60 * 60_000 },
  verify: { max: 60, windowMs: 60 * 60_000 },
  review: { max: 30, windowMs: 60 * 60_000 },
  report: { max: 30, windowMs: 60 * 60_000 },
  save: { max: 200, windowMs: 60 * 60_000 },
  demoReset: { max: 10, windowMs: 60 * 60_000 },
} as const;

export function rateLimit(kind: keyof typeof LIMITS, key: string) {
  if (process.env.STALL_DISABLE_RATE_LIMIT === "1") return;
  const { max, windowMs } = LIMITS[kind];
  const k = `${kind}:${key}`;
  const t = Date.now();
  const hits = (buckets.get(k) ?? []).filter((x) => t - x < windowMs);
  if (hits.length >= max) {
    buckets.set(k, hits);
    throw tooMany(Math.ceil((windowMs - (t - hits[0])) / 1000));
  }
  hits.push(t);
  buckets.set(k, hits);
  if (buckets.size > 50_000) buckets.clear();
}

/** Hashed client address so raw IPs never sit in memory keys or logs. */
export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}
