export type LatLng = { lat: number; lng: number };
export type BBox = { west: number; south: number; east: number; north: number };

const EARTH_RADIUS_M = 6_371_008.8;

/** Great-circle (straight-line) distance in meters. Never a walking distance. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isValidLatLng(p: Partial<LatLng> | null | undefined): p is LatLng {
  return (
    !!p &&
    typeof p.lat === "number" &&
    typeof p.lng === "number" &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    p.lat >= -90 &&
    p.lat <= 90 &&
    p.lng >= -180 &&
    p.lng <= 180
  );
}

export function bboxAround(center: LatLng, radiusM: number): BBox {
  const dLat = (radiusM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLng = dLat / Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  return {
    west: Math.max(-180, center.lng - dLng),
    east: Math.min(180, center.lng + dLng),
    south: Math.max(-90, center.lat - dLat),
    north: Math.min(90, center.lat + dLat),
  };
}

export function bboxCenter(b: BBox): LatLng {
  return { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 };
}

/** Diagonal size of a bbox in meters. */
export function bboxDiagonal(b: BBox): number {
  return haversineMeters({ lat: b.south, lng: b.west }, { lat: b.north, lng: b.east });
}

export function parseBBox(raw: string | null): BBox | null {
  if (!raw) return null;
  const parts = raw.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [west, south, east, north] = parts;
  if (south < -90 || north > 90 || south > north || west < -180 || east > 180 || west > east) return null;
  return { west, south, east, north };
}

export function bboxToString(b: BBox): string {
  return [b.west, b.south, b.east, b.north].map((n) => n.toFixed(5)).join(",");
}

/**
 * True when the map has moved enough from the last searched area that
 * offering "Search this area" is useful.
 */
export function movedSignificantly(prev: BBox, next: BBox): boolean {
  const shift = haversineMeters(bboxCenter(prev), bboxCenter(next));
  const prevSize = bboxDiagonal(prev);
  const nextSize = bboxDiagonal(next);
  const zoomRatio = nextSize / Math.max(1, prevSize);
  return shift > prevSize * 0.25 || zoomRatio > 1.6 || zoomRatio < 0.5;
}
