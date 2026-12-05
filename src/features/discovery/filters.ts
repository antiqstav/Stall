import type { Amenity } from "@/domain/constants";

export type Filters = {
  openNow: boolean;
  publicAccess: boolean;
  noPurchase: boolean;
  noCode: boolean;
  recentCode: boolean;
  minRating: number | null;
  amenities: Amenity[];
};
export const EMPTY_FILTERS: Filters = {
  openNow: false,
  publicAccess: false,
  noPurchase: false,
  noCode: false,
  recentCode: false,
  minRating: null,
  amenities: [],
};

export function activeFilterCount(f: Filters) {
  return [f.openNow, f.publicAccess, f.noPurchase, f.noCode, f.recentCode, f.minRating != null].filter(Boolean).length + f.amenities.length;
}

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.openNow) p.set("openNow", "1");
  if (f.publicAccess) p.set("public", "1");
  if (f.noPurchase) p.set("noPurchase", "1");
  if (f.noCode) p.set("noCode", "1");
  if (f.recentCode) p.set("recentCode", "1");
  if (f.minRating) p.set("minRating", String(f.minRating));
  if (f.amenities.length) p.set("amenities", f.amenities.join(","));
  return p.toString();
}
