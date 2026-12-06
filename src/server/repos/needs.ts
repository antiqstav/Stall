import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { LatLng } from "@/domain/geo";
import {
  dayIndex,
  FETCH_DEPTH,
  hourIndex,
  NEED,
  scoreCells,
  STORE_ZOOM,
  surgeWindow,
  tileBBox,
  tileOf,
  type NeedTile,
} from "@/domain/needZones";
import { all, now, one, run } from "../db";

/*
 * Anonymous "looked here" counts. See docs/NEED_ZONES.md.
 *
 * None of this runs inside tx(): that takes a global lock, and pings must
 * never queue behind each other. Each ping is a single statement instead.
 */

let salt: { day: number; value: string } | null = null;

/** Today's random salt, shared by all server instances, deleted tomorrow. */
async function saltFor(day: number): Promise<string> {
  if (salt?.day === day) return salt.value;
  await run("INSERT INTO need_salts (day, salt) VALUES (?, ?) ON CONFLICT (day) DO NOTHING", day, randomBytes(32).toString("hex"));
  const row = await one<{ salt: string }>("SELECT salt FROM need_salts WHERE day = ?", day);
  salt = { day, value: row!.salt };
  return salt.value;
}

/** Test helper. */
export function forgetSaltForTests() {
  salt = null;
}

/** Whether a request asked not to be counted, or comes from a bot. */
export function optedOut(req: Request): boolean {
  const h = req.headers;
  if (h.get("sec-gpc") === "1" || h.get("dnt") === "1") return true;
  return /bot|crawl|spider|slurp|headless|preview|fetch|curl|wget/i.test(h.get("user-agent") ?? "");
}

/**
 * Count one person looking at the square around `p`, at most once per day.
 * `who` is the raw IP and user agent: hashed with today's salt, never stored.
 */
export async function recordLook(p: LatLng, who: string, t: Date = now()): Promise<boolean> {
  const { x, y } = tileOf(p, STORE_ZOOM);
  const day = dayIndex(t);
  const hour = hourIndex(t);
  const k = createHash("sha256").update(`${await saltFor(day)}|${who}|${x}|${y}`).digest("base64url").slice(0, 22);
  // One round trip: the counters only move if the person-square pair is new today.
  const row = await one<{ n: number }>(
    `WITH s AS (
       INSERT INTO need_seen (k, day) VALUES (?, ?::int) ON CONFLICT (k) DO NOTHING RETURNING 1
     ), d AS (
       INSERT INTO need_daily (x, y, day, visitors) SELECT ?::int, ?::int, ?::int, 1 FROM s
       ON CONFLICT (x, y, day) DO UPDATE SET visitors = need_daily.visitors + 1 RETURNING 1
     ), h AS (
       INSERT INTO need_hourly (x, y, hour, visitors) SELECT ?::int, ?::int, ?::int, 1 FROM s
       ON CONFLICT (x, y, hour) DO UPDATE SET visitors = need_hourly.visitors + 1 RETURNING 1
     )
     SELECT (SELECT COUNT(*) FROM s)::int AS n, (SELECT COUNT(*) FROM d)::int AS d, (SELECT COUNT(*) FROM h)::int AS h`,
    k,
    day,
    x,
    y,
    day,
    x,
    y,
    hour,
  );
  await maybeSweep(t);
  return Number(row?.n ?? 0) > 0;
}

let lastSweep = 0;

/** Drop what's past its keep date. At most every 10 minutes per server instance. */
export async function maybeSweep(t: Date = now(), force = false) {
  if (!force && t.getTime() - lastSweep < 10 * 60_000) return;
  lastSweep = t.getTime();
  const day = dayIndex(t);
  await run("DELETE FROM need_salts WHERE day < ?::int", day);
  await run("DELETE FROM need_seen WHERE day < ?::int", day);
  await run("DELETE FROM need_daily WHERE day < ?::int", day - NEED.dailyKeepDays);
  await run("DELETE FROM need_hourly WHERE hour < ?::int", hourIndex(t) - NEED.hourlyKeepHours);
  if (salt && salt.day < day) salt = null;
}

/** Test helper. */
export function resetSweepForTests() {
  lastSweep = 0;
}

/**
 * Need zones inside one fetch tile, as squares at zoom z + FETCH_DEPTH.
 * Three aggregated, indexed queries; the result is the same for everyone,
 * so the route caches it on the CDN.
 */
export async function needTile(z: number, tx: number, ty: number, t: Date = now()): Promise<NeedTile> {
  const cellZoom = z + FETCH_DEPTH;
  const shift = 2 ** (STORE_ZOOM - cellZoom);
  // Stored squares under this tile, as an inclusive range.
  const span = 2 ** (STORE_ZOOM - z);
  const x0 = tx * span;
  const y0 = ty * span;
  const x1 = x0 + span - 1;
  const y1 = y0 + span - 1;
  const today = dayIndex(t);

  const demand = await all<{ x: number; y: number; people: number }>(
    `SELECT x / ?::int AS x, y / ?::int AS y, SUM(visitors)::int AS people
       FROM need_daily
      WHERE x BETWEEN ?::int AND ?::int AND y BETWEEN ?::int AND ?::int AND day > ?::int
      GROUP BY 1, 2`,
    shift,
    shift,
    x0,
    x1,
    y0,
    y1,
    today - NEED.windowDays,
  );

  const w = surgeWindow(t);
  const surges = await all<{ x: number; y: number; recent: number; baseline: number }>(
    `SELECT x / ?::int AS x, y / ?::int AS y,
            COALESCE(SUM(visitors) FILTER (WHERE hour >= ?::int), 0)::int AS recent,
            COALESCE(SUM(visitors) FILTER (WHERE hour < ?::int AND MOD(hour, 24) IN (${w.hoursOfDay.map(() => "?::int").join(", ")})), 0)::int AS baseline
       FROM need_hourly
      WHERE x BETWEEN ?::int AND ?::int AND y BETWEEN ?::int AND ?::int AND hour >= ?::int
      GROUP BY 1, 2`,
    shift,
    shift,
    w.from,
    w.from,
    ...w.hoursOfDay,
    x0,
    x1,
    y0,
    y1,
    w.from - NEED.surgeBaselineDays * 24,
  );

  // Listings in the tile plus one square of margin, for neighbours.
  const inner = tileBBox(z, tx, ty);
  const margin = tileBBox(cellZoom, tx * 2 ** FETCH_DEPTH, ty * 2 ** FETCH_DEPTH);
  const dLat = margin.north - margin.south;
  const dLng = margin.east - margin.west;
  // Grouped to squares in SQL (Web Mercator, as tileOf), so a dense city returns a few rows, not every listing.
  const n = 2 ** cellZoom;
  const supply = await all<{ x: number; y: number; weight: number }>(
    `SELECT FLOOR((lng + 180) / 360 * ?::float8)::int AS x,
            FLOOR((1 - LN(TAN(RADIANS(lat)) + 1 / COS(RADIANS(lat))) / PI()) / 2 * ?::float8)::int AS y,
            SUM(CASE WHEN access_type = 'public' THEN 1 ELSE ?::float8 END)::float8 AS weight
       FROM bathrooms
      WHERE listing_status = 'active' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?
      GROUP BY 1, 2`,
    n,
    n,
    NEED.restrictedWeight,
    inner.south - dLat,
    inner.north + dLat,
    inner.west - dLng,
    inner.east + dLng,
  );

  const num = <T extends { x: number; y: number }>(r: T) => ({ ...r, x: Number(r.x), y: Number(r.y) });
  return {
    z,
    x: tx,
    y: ty,
    cellZoom,
    cells: scoreCells(
      cellZoom,
      demand.map((d) => ({ ...num(d), people: Number(d.people) })),
      surges.map((s) => ({ ...num(s), recent: Number(s.recent), baseline: Number(s.baseline) })),
      supply.map((r) => ({ ...num(r), weight: Number(r.weight) })),
    ),
  };
}
