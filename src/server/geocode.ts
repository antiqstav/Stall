import "server-only";
import type { SearchResult } from "@/domain/types";
import { getConfig } from "./config";
import { log } from "./log";

/**
 * Geocoding adapter. The default provider is OpenStreetMap Nominatim, called
 * from the server so the browser never contacts it directly. Only the typed
 * query and the current map viewport are sent — never the person's location.
 * Nominatim's usage policy allows at most 1 request/second, so requests are
 * serialized and results cached. Swap providers by implementing `Geocoder`.
 */
export interface Geocoder {
  name: string;
  attribution: string;
  search(q: string, viewbox: [number, number, number, number] | null, signal?: AbortSignal): Promise<SearchResult[]>;
}

const cache = new Map<string, { at: number; results: SearchResult[] }>();
let lastCall = 0;
let chain: Promise<unknown> = Promise.resolve();

function throttle<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    const wait = Math.max(0, lastCall + 1100 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  chain = next.catch(() => undefined);
  return next;
}

class NominatimGeocoder implements Geocoder {
  name = "nominatim";
  attribution = "Search by OpenStreetMap Nominatim";
  constructor(private baseUrl: string, private userAgent: string) {}

  async search(q: string, viewbox: [number, number, number, number] | null): Promise<SearchResult[]> {
    const key = `${q.toLowerCase()}|${viewbox?.map((n) => n.toFixed(2)).join(",") ?? ""}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 24 * 3_600_000) return hit.results;
    const url = new URL("/search", this.baseUrl);
    url.searchParams.set("q", q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "6");
    url.searchParams.set("addressdetails", "0");
    if (viewbox) url.searchParams.set("viewbox", viewbox.join(","));
    const res = await throttle(() =>
      fetch(url, { headers: { "User-Agent": this.userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(6000) }),
    );
    if (!res.ok) throw new Error(`geocoder_status_${res.status}`);
    const data = (await res.json()) as { place_id: number; display_name: string; lat: string; lon: string; boundingbox?: string[]; name?: string }[];
    const results: SearchResult[] = data.map((d) => {
      const [title, ...rest] = d.display_name.split(", ");
      const bb = d.boundingbox?.map(Number);
      return {
        kind: "place",
        id: `osm-${d.place_id}`,
        title: d.name || title,
        subtitle: rest.slice(0, 3).join(", ") || null,
        lat: Number(d.lat),
        lng: Number(d.lon),
        // Nominatim bbox order: [south, north, west, east] → [west, south, east, north]
        bbox: bb && bb.length === 4 ? [bb[2], bb[0], bb[3], bb[1]] : null,
      };
    });
    cache.set(key, { at: Date.now(), results });
    if (cache.size > 2000) cache.clear();
    return results;
  }
}

let instance: Geocoder | null | undefined;
export function getGeocoder(): Geocoder | null {
  if (instance !== undefined) return instance;
  const cfg = getConfig();
  if (cfg.geocoder === "none") instance = null;
  else {
    const ua = `Stall/0.1 (community bathroom finder${cfg.appUrl ? `; ${cfg.appUrl}` : ""}${cfg.geocoderContact ? `; ${cfg.geocoderContact}` : ""})`;
    instance = new NominatimGeocoder(cfg.nominatimUrl, ua);
  }
  return instance;
}

export async function geocode(q: string, viewbox: [number, number, number, number] | null) {
  const g = getGeocoder();
  if (!g) return { results: [] as SearchResult[], status: "disabled" as const };
  try {
    return { results: await g.search(q, viewbox), status: "ok" as const };
  } catch (err) {
    log.error("geocoder_failed", err);
    return { results: [] as SearchResult[], status: "failed" as const };
  }
}
