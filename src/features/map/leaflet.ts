"use client";
import type * as Leaflet from "leaflet";

/** Lazy-load Leaflet (and its CSS) only in the browser, only when a map is shown. */
let promise: Promise<typeof Leaflet> | null = null;
export function loadLeaflet(): Promise<typeof Leaflet> {
  if (!promise) {
    promise = Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([L]) => (L as unknown as { default: typeof Leaflet }).default ?? L);
    promise.catch(() => {
      promise = null;
    });
  }
  return promise;
}

export const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
