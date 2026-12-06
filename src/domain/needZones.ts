/**
 * Need zones: where many people look for a bathroom and few are listed.
 * Pure functions shared by the server (scoring) and the client (grid math).
 * Design and reasoning: docs/NEED_ZONES.md.
 */
import type { BBox, LatLng } from "./geo";

/** Demand is stored per map tile at this zoom (a few blocks across). */
export const STORE_ZOOM = 16;
/** A fetch tile at zoom z returns squares at zoom z + this. */
export const FETCH_DEPTH = 4;
/** Squares are never shown coarser than this zoom, or finer than STORE_ZOOM. */
export const MIN_CELL_ZOOM = 14;
/** The layer hides below this map zoom. */
export const MIN_MAP_ZOOM = 12;
/** The browser pings only at this map zoom or closer, after the map is still this long. */
export const PING_MIN_ZOOM = 15;
export const PING_DWELL_MS = 4000;

export const NEED = {
  /** Days of demand behind a need level. */
  windowDays: 28,
  /** Fewer distinct people than this in the window: the square isn't returned at all. */
  minPeople: 10,
  /** Need = people ÷ (1 + supply). */
  levels: [10, 30, 100] as const,
  /** Neighbours' listings count this much toward a square's supply. */
  neighbourWeight: 0.5,
  /** Listings not everyone can use count this much. */
  restrictedWeight: 0.5,
  /** Surges compare the last few hours with the same hours on previous days. */
  surgeHours: 2,
  surgeBaselineDays: 7,
  surgeMin: 8,
  surgeFactor: 3,
  surgeSlack: 3,
  /** Retention. */
  dailyKeepDays: 29,
  hourlyKeepHours: 8 * 24,
} as const;

export type NeedLevel = 1 | 2 | 3;
export const NEED_LABELS: Record<NeedLevel, string> = { 1: "Some need", 2: "High need", 3: "Very high need" };
/** One hue, stronger with need; surges get a dashed outline. Shared by the map and its legend. */
export const NEED_STYLE = { fill: "#c2410c", stroke: "#9a3412", opacity: { 1: 0.24, 2: 0.4, 3: 0.58 } as Record<NeedLevel, number> };

export type NeedCell = {
  /** Tile coordinates at `z`. */
  z: number;
  x: number;
  y: number;
  level: NeedLevel | null;
  surge: boolean;
};

export type NeedTile = { z: number; x: number; y: number; cellZoom: number; cells: NeedCell[] };

/* ---------------- Web Mercator tiles ---------------- */

export function tileOf(p: LatLng, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const lat = Math.max(-85.05112878, Math.min(85.05112878, p.lat));
  const rad = (lat * Math.PI) / 180;
  const x = Math.floor(((p.lng + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
}

/** The bbox a tile covers. */
export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lng = (i: number) => (i / n) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return { west: lng(x), east: lng(x + 1), north: lat(y), south: lat(y + 1) };
}

export function isValidTile(z: number, x: number, y: number): boolean {
  const n = 2 ** z;
  return [z, x, y].every(Number.isInteger) && x >= 0 && y >= 0 && x < n && y < n;
}

/** Square size shown at a map zoom: smaller squares as you zoom in. */
export function cellZoomFor(mapZoom: number): number {
  return Math.max(MIN_CELL_ZOOM, Math.min(STORE_ZOOM, Math.floor(mapZoom) + 2));
}

/** Fetch tiles covering a view, at the zoom whose children are the shown squares. */
export function fetchTilesFor(view: BBox, mapZoom: number): { z: number; x: number; y: number }[] {
  if (mapZoom < MIN_MAP_ZOOM) return [];
  const z = cellZoomFor(mapZoom) - FETCH_DEPTH;
  const a = tileOf({ lat: view.north, lng: view.west }, z);
  const b = tileOf({ lat: view.south, lng: view.east }, z);
  const out: { z: number; x: number; y: number }[] = [];
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) out.push({ z, x, y });
  return out.slice(0, 16);
}

/* ---------------- Scoring ---------------- */

export function needLevel(people: number, supply: number): NeedLevel | null {
  if (people < NEED.minPeople) return null;
  const need = people / (1 + supply);
  if (need >= NEED.levels[2]) return 3;
  if (need >= NEED.levels[1]) return 2;
  if (need >= NEED.levels[0]) return 1;
  return null;
}

export function isSurge(recent: number, baselineTotal: number): boolean {
  const usual = baselineTotal / NEED.surgeBaselineDays;
  return recent >= NEED.surgeMin && recent >= NEED.surgeFactor * usual + NEED.surgeSlack;
}

type Key = `${number},${number}`;
const key = (x: number, y: number): Key => `${x},${y}`;

/**
 * Score the squares of one fetch tile. Inputs are already grouped to the
 * shown zoom; `supply` may include squares just outside the tile (neighbours).
 * Squares below the privacy floor are dropped entirely.
 */
export function scoreCells(
  z: number,
  demand: { x: number; y: number; people: number }[],
  surges: { x: number; y: number; recent: number; baseline: number }[],
  supply: { x: number; y: number; weight: number }[],
): NeedCell[] {
  const sup = new Map<Key, number>();
  for (const s of supply) sup.set(key(s.x, s.y), (sup.get(key(s.x, s.y)) ?? 0) + s.weight);
  const surgeAt = new Map<Key, boolean>();
  for (const s of surges) surgeAt.set(key(s.x, s.y), isSurge(s.recent, s.baseline));

  const out: NeedCell[] = [];
  for (const d of demand) {
    if (d.people < NEED.minPeople) continue;
    let s = sup.get(key(d.x, d.y)) ?? 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) if (dx || dy) s += NEED.neighbourWeight * (sup.get(key(d.x + dx, d.y + dy)) ?? 0);
    const level = needLevel(d.people, s);
    const surge = surgeAt.get(key(d.x, d.y)) ?? false;
    if (level || surge) out.push({ z, x: d.x, y: d.y, level, surge });
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

/* ---------------- Time buckets ---------------- */

export const dayIndex = (t: Date) => Math.floor(t.getTime() / 86_400_000);
export const hourIndex = (t: Date) => Math.floor(t.getTime() / 3_600_000);

/** Hours of the day (UTC) in the current surge window, and its first hour index. */
export function surgeWindow(t: Date): { from: number; hoursOfDay: number[] } {
  const h = hourIndex(t);
  const from = h - NEED.surgeHours + 1;
  return { from, hoursOfDay: Array.from({ length: NEED.surgeHours }, (_, i) => (((from + i) % 24) + 24) % 24) };
}
