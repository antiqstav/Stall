/**
 * Indoor directions: where a bathroom is inside its venue (floor, wing or
 * zone, which entrance to use) and the steps to walk there. Free text, written
 * by contributors, so everything here treats it as plain words.
 */

export const INDOOR_LIMITS = {
  floorMax: 40,
  zoneMax: 60,
  entranceMax: 120,
  stepMax: 140,
  stepsMax: 8,
} as const;

export type IndoorDirections = {
  /** "Level 2", "Ground floor", "B1". */
  floor: string | null;
  /** Wing, zone, concourse or terminal: "East wing", "Food court". */
  zone: string | null;
  /** Which way in: "Enter from 5th Ave". */
  entrance: string | null;
  /** Ordered steps from the entrance to the door. */
  steps: string[];
};

export const EMPTY_INDOOR: IndoorDirections = { floor: null, zone: null, entrance: null, steps: [] };

export function hasIndoor(d: IndoorDirections | null | undefined): boolean {
  return !!d && !!(d.floor || d.zone || d.entrance || d.steps.length);
}

/** "Level 2 · East wing", or null when neither is known. */
export function indoorLine(floor: string | null | undefined, zone: string | null | undefined): string | null {
  const parts = [floor, zone].filter((s): s is string => !!s && !!s.trim());
  return parts.length ? parts.join(" · ") : null;
}

export function parseSteps(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()) : [];
  } catch {
    return [];
  }
}

const ORDINAL = /(\d+)\s*(?:st|nd|rd|th)?/;

/**
 * A rough height for ordering floors from the lowest up: basements are
 * negative, ground is 0. Returns null for names it can't place ("Food court"),
 * which sort after the floors it understands.
 */
export function floorRank(floor: string | null | undefined): number | null {
  if (!floor) return null;
  const f = floor.trim().toLowerCase();
  if (!f) return null;
  const n = f.match(ORDINAL);
  const num = n ? Number(n[1]) : null;
  if (/basement|cellar|underground|parking|garage|^b\s*\d*$|^b\d|^p\d|^lower ground/.test(f)) return -(num ?? 1);
  if (/lower level|lower concourse|downstairs/.test(f)) return -1;
  if (/ground|^g$|^gf$|^g\b|lobby|street level|main floor|main level|^l?0$/.test(f)) return 0;
  if (/mezz/.test(f)) return 0.5;
  if (/upstairs|upper level/.test(f)) return 1;
  if (/roof/.test(f)) return 1000;
  if (num != null && /^(level|floor|fl|l|lvl|storey|story)?\s*\d|(floor|level|fl)\b/.test(f)) return num;
  return null;
}

export function compareFloors(a: string | null | undefined, b: string | null | undefined): number {
  const ra = floorRank(a);
  const rb = floorRank(b);
  if (ra != null && rb != null && ra !== rb) return ra - rb;
  if (ra != null && rb == null) return -1;
  if (ra == null && rb != null) return 1;
  if (!a && b) return 1;
  if (a && !b) return -1;
  return (a ?? "").localeCompare(b ?? "", undefined, { numeric: true, sensitivity: "base" });
}

/** Group items by floor, lowest floor first; items with no floor come last under `null`. */
export function groupByFloor<T>(items: T[], floorOf: (t: T) => string | null): { floor: string | null; items: T[] }[] {
  const groups = new Map<string, { floor: string | null; items: T[] }>();
  for (const it of items) {
    const raw = floorOf(it)?.trim() || null;
    const key = raw ? raw.toLowerCase().replace(/\s+/g, " ") : "";
    const g = groups.get(key) ?? { floor: raw, items: [] };
    g.items.push(it);
    groups.set(key, g);
  }
  return [...groups.values()].sort((x, y) => compareFloors(x.floor, y.floor));
}
