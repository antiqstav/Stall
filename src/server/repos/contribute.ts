import "server-only";
import { AMENITIES, type Amenity, type TriState } from "@/domain/constants";
import { bboxAround, haversineMeters } from "@/domain/geo";
import { bathroomRef, nameSimilarity, normalizeName } from "@/domain/text";
import type { DuplicateCandidate, SessionUser } from "@/domain/types";
import type { CreateBathroomInput, EditBathroomInput } from "@/domain/validation";
import { getConfig } from "../config";
import { all, newId, nowIso, one, run, tx, type SqlValue } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { BATHROOM_SELECT, type BathroomRow } from "./rows";
import { requireRow } from "./bathrooms";

/**
 * Duplicate detection. Candidates come from proximity plus name / venue /
 * label similarity. A candidate is "strong" only when it looks like the *same
 * bathroom* (same place and same — or no — label). Different labels at the
 * same venue are treated as distinct bathrooms and never blocked.
 */
export async function findDuplicates(input: { lat: number; lng: number; name: string; label?: string | null; venueId?: string | null }): Promise<DuplicateCandidate[]> {
  const radius = getConfig().policy.duplicateRadiusM;
  const box = bboxAround(input, radius);
  const rows = await all<BathroomRow>(
    `${BATHROOM_SELECT} WHERE ((b.lat BETWEEN ? AND ? AND b.lng BETWEEN ? AND ?) OR b.venue_id = ?)
       AND b.listing_status IN ('active','temporarily_unavailable') LIMIT 200`,
    box.south,
    box.north,
    box.west,
    box.east,
    input.venueId ?? "",
  );
  const labelNorm = normalizeName(input.label ?? "");
  const out: DuplicateCandidate[] = [];
  for (const r of rows) {
    const distanceM = Math.round(haversineMeters(input, r));
    const sameVenue = !!input.venueId && r.venue_id === input.venueId;
    const sim = nameSimilarity(input.name, r.v_name);
    const sameLabel = labelNorm === normalizeName(r.label ?? "");
    let reason: DuplicateCandidate["reason"] | null = null;
    if (sameVenue) reason = "same_venue";
    else if (sim >= 0.5 && distanceM <= radius) reason = "same_name_nearby";
    else if (distanceM <= 15) reason = "very_close";
    if (!reason) continue;
    out.push({
      id: r.id,
      ref: bathroomRef(r.id, r.v_name, r.label),
      venueId: r.venue_id,
      name: r.v_name,
      label: r.label,
      distanceM,
      reason,
      strong: reason !== "very_close" && sameLabel,
    });
  }
  return out.sort((a, b) => Number(b.strong) - Number(a.strong) || a.distanceM - b.distanceM).slice(0, 8);
}

async function writeAmenities(bathroomId: string, userId: string, amenities: Partial<Record<Amenity, TriState>>, at: string) {
  for (const a of AMENITIES) {
    const v = amenities[a];
    if (v === undefined) continue;
    if (v === "unknown") {
      // "Unknown" withdraws only this person's own report; others' reports stay.
      await run("DELETE FROM amenity_observations WHERE bathroom_id = ? AND amenity = ? AND user_id = ?", bathroomId, a, userId);
    } else {
      await run(
        `INSERT INTO amenity_observations (id, bathroom_id, amenity, value, user_id, observed_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (bathroom_id, amenity, user_id) DO UPDATE SET value = excluded.value, observed_at = excluded.observed_at`,
        newId(),
        bathroomId,
        a,
        v,
        userId,
        at,
      );
    }
  }
}

export type CreateResult = { id: string; replayed: boolean };

export async function createBathroom(user: SessionUser, input: CreateBathroomInput): Promise<CreateResult> {
  return await tx(async () => {
    // Idempotency: a retry or double-tap with the same request id returns the original record.
    const existing = await one<{ id: string }>(
      "SELECT id FROM bathrooms WHERE created_by = ? AND client_request_id = ?",
      user.id,
      input.clientRequestId,
    );
    if (existing) return { id: existing.id, replayed: true };

    const t = nowIso();
    let venueId = input.venueId ?? null;
    let venueName: string;
    let venueLat: number;
    let venueLng: number;
    if (venueId) {
      const v = await one<{ name: string; lat: number; lng: number }>("SELECT name, lat, lng FROM venues WHERE id = ?", venueId);
      if (!v) throw notFound("That place");
      venueName = v.name;
      venueLat = v.lat;
      venueLng = v.lng;
    } else {
      const v = input.venue!;
      venueName = v.name;
      venueLat = v.lat;
      venueLng = v.lng;
    }
    const point = input.point ?? { lat: venueLat, lng: venueLng };

    const dupes = await findDuplicates({ lat: point.lat, lng: point.lng, name: venueName, label: input.bathroom.label, venueId });
    const blocking = dupes.filter((d) => d.strong && !input.acknowledgedDistinctFrom.includes(d.id));
    if (blocking.length) {
      throw conflict("possible_duplicate", "This looks like a bathroom that's already on Stall.", { candidates: dupes });
    }

    if (!venueId) {
      const v = input.venue!;
      venueId = newId();
      await run(
        `INSERT INTO venues (id, name, name_norm, category, address_line, locality, region, postal_code, country_code,
                             lat, lng, timezone, hours_json, hours_updated_at, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        venueId,
        v.name,
        normalizeName(v.name),
        v.category,
        v.addressLine ?? null,
        v.locality ?? null,
        v.region ?? null,
        v.postalCode ?? null,
        v.countryCode ?? null,
        v.lat,
        v.lng,
        v.timezone,
        v.hours ? JSON.stringify(v.hours) : null,
        v.hours ? t : null,
        user.id,
        t,
        t,
      );
    }

    const b = input.bathroom;
    // Hours for a new venue live on the venue; for a second bathroom at a known venue they are bathroom-specific.
    const bathroomHours = input.venueId && b.hours ? b.hours : null;
    const id = newId();
    await run(
      `INSERT INTO bathrooms (id, venue_id, label, label_norm, lat, lng, finding_instructions, floor, zone, entrance, steps_json,
                              access_type, purchase_required,
                              fee_status, fee_amount_minor, fee_currency, fee_note, access_method, hours_json, hours_updated_at,
                              details_confirmed_at, created_by, client_request_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      venueId,
      b.label ?? null,
      normalizeName(b.label ?? ""),
      point.lat,
      point.lng,
      b.findingInstructions ?? null,
      b.indoor?.floor ?? null,
      b.indoor?.zone ?? null,
      b.indoor?.entrance ?? null,
      stepsJson(b.indoor?.steps),
      b.accessType,
      b.purchaseRequired,
      b.fee?.status ?? "unknown",
      b.fee?.status === "paid" ? (b.fee.amountMinor ?? null) : null,
      b.fee?.status === "paid" ? (b.fee.currency ?? null) : null,
      b.fee?.note ?? null,
      b.accessMethod,
      bathroomHours ? JSON.stringify(bathroomHours) : null,
      bathroomHours ? t : null,
      t,
      user.id,
      input.clientRequestId,
      t,
      t,
    );
    await writeAmenities(id, user.id, b.amenities, t);
    if (input.code) {
      await run(
        `INSERT INTO access_code_versions (id, bathroom_id, code, state, submitted_by, submitted_at, client_request_id)
         VALUES (?, ?, ?, 'current', ?, ?, ?)`,
        newId(),
        id,
        input.code,
        user.id,
        t,
        input.clientRequestId,
      );
    }
    return { id, replayed: false };
  });
}

const stepsJson = (steps: string[] | undefined) => (steps?.length ? JSON.stringify(steps) : null);

/** Fields that change identity/location. They always go to moderator review. */
const REVIEW_REQUIRED = ["name", "category", "addressLine", "point"] as const;

export type EditResult = { suggestionId: string; applied: string[]; pending: string[]; replayed: boolean };

export async function editBathroom(user: SessionUser, bathroomId: string, input: EditBathroomInput): Promise<EditResult> {
  return await tx(async () => {
    const prior = await one<{ id: string; applied_fields_json: string; pending_fields_json: string }>(
      "SELECT id, applied_fields_json, pending_fields_json FROM edit_suggestions WHERE user_id = ? AND client_request_id = ?",
      user.id,
      input.clientRequestId,
    );
    if (prior) {
      return { suggestionId: prior.id, applied: JSON.parse(prior.applied_fields_json), pending: JSON.parse(prior.pending_fields_json), replayed: true };
    }
    const row = await requireRow(bathroomId);
    if (row.listing_status === "merged") throw badRequest("This listing was merged into another one. Edit that listing instead.");
    const locked = new Set<string>(JSON.parse(row.locked_fields || "[]"));
    const c = input.changes;
    const applied: string[] = [];
    const pending: string[] = [];
    const t = nowIso();
    const sets: string[] = [];
    const params: SqlValue[] = [];

    const isModerator = user.role === "moderator";
    for (const key of Object.keys(c) as (keyof typeof c)[]) {
      if (c[key] === undefined || key === "confirmDetails") continue;
      const needsReview = !isModerator && ((REVIEW_REQUIRED as readonly string[]).includes(key) || locked.has(key));
      (needsReview ? pending : applied).push(key);
    }

    const apply = (k: string) => applied.includes(k);
    if (apply("label")) {
      sets.push("label = ?", "label_norm = ?");
      params.push(c.label ?? null, normalizeName(c.label ?? ""));
    }
    if (apply("findingInstructions")) {
      sets.push("finding_instructions = ?");
      params.push(c.findingInstructions ?? null);
    }
    if (apply("indoor") && c.indoor) {
      sets.push("floor = ?", "zone = ?", "entrance = ?", "steps_json = ?");
      params.push(c.indoor.floor ?? null, c.indoor.zone ?? null, c.indoor.entrance ?? null, stepsJson(c.indoor.steps));
    }
    if (apply("accessType")) {
      sets.push("access_type = ?");
      params.push(c.accessType!);
    }
    if (apply("purchaseRequired")) {
      sets.push("purchase_required = ?");
      params.push(c.purchaseRequired!);
    }
    if (apply("fee") && c.fee) {
      sets.push("fee_status = ?", "fee_amount_minor = ?", "fee_currency = ?", "fee_note = ?");
      params.push(
        c.fee.status,
        c.fee.status === "paid" ? (c.fee.amountMinor ?? null) : null,
        c.fee.status === "paid" ? (c.fee.currency ?? null) : null,
        c.fee.note ?? null,
      );
    }
    if (apply("accessMethod")) {
      sets.push("access_method = ?");
      params.push(c.accessMethod!);
    }
    if (apply("bathroomHours")) {
      sets.push("hours_json = ?", "hours_updated_at = ?");
      params.push(c.bathroomHours ? JSON.stringify(c.bathroomHours) : null, t);
    }
    if (apply("point") && c.point) {
      sets.push("lat = ?", "lng = ?");
      params.push(c.point.lat, c.point.lng);
    }
    // Any applied edit or an explicit "still accurate" confirms listing details.
    // It never touches code timestamps: code freshness is tracked separately.
    if (applied.length || c.confirmDetails) {
      sets.push("details_confirmed_at = ?");
      params.push(t);
    }
    if (sets.length) {
      sets.push("updated_at = ?");
      params.push(t, bathroomId);
      await run(`UPDATE bathrooms SET ${sets.join(", ")} WHERE id = ?`, ...params);
    }
    if (apply("amenities") && c.amenities) await writeAmenities(bathroomId, user.id, c.amenities, t);

    const venueSets: string[] = [];
    const venueParams: SqlValue[] = [];
    if (apply("venueHours")) {
      venueSets.push("hours_json = ?", "hours_updated_at = ?");
      venueParams.push(c.venueHours ? JSON.stringify(c.venueHours) : null, t);
    }
    if (apply("name") && c.name) {
      venueSets.push("name = ?", "name_norm = ?");
      venueParams.push(c.name, normalizeName(c.name));
    }
    if (apply("category") && c.category) {
      venueSets.push("category = ?");
      venueParams.push(c.category);
    }
    if (apply("addressLine")) {
      venueSets.push("address_line = ?");
      venueParams.push(c.addressLine ?? null);
    }
    if (venueSets.length) {
      venueSets.push("updated_at = ?");
      venueParams.push(t, row.venue_id);
      await run(`UPDATE venues SET ${venueSets.join(", ")} WHERE id = ?`, ...venueParams);
    }

    const state = pending.length === 0 ? "applied" : applied.length ? "partially_applied" : "pending";
    const suggestionId = newId();
    await run(
      `INSERT INTO edit_suggestions (id, bathroom_id, user_id, changes_json, applied_fields_json, pending_fields_json, note, state,
                                     client_request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      suggestionId,
      bathroomId,
      user.id,
      JSON.stringify(c),
      JSON.stringify(applied),
      JSON.stringify(pending),
      input.note ?? null,
      state,
      input.clientRequestId,
      t,
    );
    return { suggestionId, applied, pending, replayed: false };
  });
}

/** Moderator: apply the pending fields of a suggestion. */
export async function applyPendingSuggestion(moderator: SessionUser, suggestionId: string) {
  const s = await one<{ bathroom_id: string; changes_json: string; pending_fields_json: string; state: string }>(
    "SELECT bathroom_id, changes_json, pending_fields_json, state FROM edit_suggestions WHERE id = ?",
    suggestionId,
  );
  if (!s) throw notFound("That suggestion");
  if (s.state !== "pending" && s.state !== "partially_applied") throw badRequest("This suggestion was already resolved.");
  const changes = JSON.parse(s.changes_json) as EditBathroomInput["changes"];
  const pendingKeys = JSON.parse(s.pending_fields_json) as string[];
  const subset = Object.fromEntries(pendingKeys.map((k) => [k, (changes as Record<string, unknown>)[k]]));
  return await tx(async () => {
    await editBathroom(moderator, s.bathroom_id, { clientRequestId: `mod-${suggestionId}`, changes: subset as EditBathroomInput["changes"], note: null });
    await run("UPDATE edit_suggestions SET state = 'accepted', resolved_by = ?, resolved_at = ? WHERE id = ?", moderator.id, nowIso(), suggestionId);
    return s.bathroom_id;
  });
}
