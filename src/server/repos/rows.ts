import "server-only";
import type { SqlValue } from "../db";
import type { AccessMethod, AccessType, FeeStatus, ListingStatus, TriState, VenueCategory } from "@/domain/constants";
import type { WeeklyHours } from "@/domain/hours";
import type { PublicAuthor } from "@/domain/types";

export type BathroomRow = {
  id: string;
  venue_id: string;
  label: string | null;
  lat: number;
  lng: number;
  finding_instructions: string | null;
  floor: string | null;
  zone: string | null;
  entrance: string | null;
  steps_json: string | null;
  access_type: AccessType;
  purchase_required: TriState;
  fee_status: FeeStatus;
  fee_amount_minor: number | null;
  fee_currency: string | null;
  fee_note: string | null;
  access_method: AccessMethod;
  hours_json: string | null;
  hours_updated_at: string | null;
  listing_status: ListingStatus;
  status_note: string | null;
  merged_into_id: string | null;
  locked_fields: string;
  details_confirmed_at: string;
  is_sample: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  v_name: string;
  v_category: VenueCategory;
  v_address_line: string | null;
  v_locality: string | null;
  v_region: string | null;
  v_postal_code: string | null;
  v_country_code: string | null;
  v_lat: number;
  v_lng: number;
  v_timezone: string;
  v_hours_json: string | null;
  v_hours_updated_at: string | null;
};

export const BATHROOM_SELECT = `
  SELECT b.*, v.name AS v_name, v.category AS v_category, v.address_line AS v_address_line,
         v.locality AS v_locality, v.region AS v_region, v.postal_code AS v_postal_code,
         v.country_code AS v_country_code, v.lat AS v_lat, v.lng AS v_lng, v.timezone AS v_timezone,
         v.hours_json AS v_hours_json, v.hours_updated_at AS v_hours_updated_at
    FROM bathrooms b JOIN venues v ON v.id = b.venue_id`;

export function parseHours(json: string | null): WeeklyHours | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as WeeklyHours;
  } catch {
    return null;
  }
}

export function placeholders(n: number) {
  return Array.from({ length: n }, () => "?").join(",");
}

export function inList(ids: string[]): { sql: string; params: SqlValue[] } {
  return { sql: `(${placeholders(Math.max(ids.length, 1))})`, params: ids.length ? ids : [""] };
}

export type AuthorRow = { id: string; display_name: string; avatar_hue: number; is_sample: number; deleted_at: string | null; email_verified_at?: string | null };
export const AUTHOR_COLS = "id, display_name, avatar_hue, is_sample, deleted_at, email_verified_at";
export function toAuthor(r: AuthorRow): PublicAuthor {
  return {
    id: r.deleted_at ? "former" : r.id,
    displayName: r.deleted_at ? "Former contributor" : r.display_name,
    avatarHue: r.avatar_hue,
    isSample: !!r.is_sample,
    isFormer: !!r.deleted_at,
    verified: !r.deleted_at && !!r.email_verified_at,
  };
}
