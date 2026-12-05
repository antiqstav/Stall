import { parseBBox } from "@/domain/geo";
import { bathroomRef } from "@/domain/text";
import type { SearchResult } from "@/domain/types";
import { geocode } from "@/server/geocode";
import { json, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { searchVenues } from "@/server/repos/bathrooms";

/** Searches Stall's own listings, then (if configured) an external geocoder for addresses and areas. */
export const GET = route(async (req) => {
  await rateLimit("search", clientKey(req));
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return json({ venues: [], places: [], geocoder: "skipped" });
  const bbox = parseBBox(url.searchParams.get("near"));
  const venues: SearchResult[] = (await searchVenues(q)).map((v) => ({
    kind: "venue",
    id: v.id,
    title: v.label ? `${v.v_name} · ${v.label}` : v.v_name,
    subtitle: [v.v_address_line, v.v_locality].filter(Boolean).join(", ") || null,
    lat: v.lat,
    lng: v.lng,
    bathroomRef: bathroomRef(v.id, v.v_name, v.label),
  }));
  const { results, status } = await geocode(q, bbox ? [bbox.west, bbox.north, bbox.east, bbox.south] : null);
  return json({ venues, places: results, geocoder: status });
});
