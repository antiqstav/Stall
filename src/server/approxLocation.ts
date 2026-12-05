import "server-only";
import { headers } from "next/headers";
import type { LatLng } from "@/domain/geo";

/**
 * The visitor's rough area, so the map opens near them instead of a fixed city.
 * Vercel looks it up from the IP address and sets these headers; elsewhere
 * they're absent and this returns null. City-level at best, rounded further to
 * about 1 km. Used only to place the map: never stored or logged.
 */
export async function approxCenter(): Promise<LatLng | null> {
  const h = await headers();
  const rawLat = h.get("x-vercel-ip-latitude");
  const rawLng = h.get("x-vercel-ip-longitude");
  if (!rawLat || !rawLng) return null;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}
