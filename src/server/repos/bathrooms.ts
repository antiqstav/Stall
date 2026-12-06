import "server-only";
import { AMENITIES, type Amenity } from "@/domain/constants";
import { assessCode, isRecentlyWorking, type CodeAssessment } from "@/domain/codePolicy";
import { bboxCenter, haversineMeters, type BBox } from "@/domain/geo";
import { openStatus } from "@/domain/hours";
import { compareFloors, parseSteps } from "@/domain/indoor";
import { isOutOfService, liveRankPenalty } from "@/domain/liveStatus";
import { averageRating, bayesianRating, bestNearbyScore, cleanlinessEstimate, type SortMode } from "@/domain/ranking";
import { bathroomRef, venueRef } from "@/domain/text";
import type {
  AmenitySummary,
  BathroomDetail,
  BathroomSummary,
  CodeAvailability,
  PublicCode,
  RatingSummary,
  ReviewDTO,
  SessionUser,
  VenueDetail,
} from "@/domain/types";
import { getConfig } from "../config";
import { all, now, one } from "../db";
import { notFound } from "../errors";
import { AUTHOR_COLS, BATHROOM_SELECT, inList, parseHours, toAuthor, type AuthorRow, type BathroomRow } from "./rows";
import { liveStatusFor, myCheckin, usualTimesFor } from "./status";

type CodeVersionRow = {
  id: string;
  bathroom_id: string;
  code: string;
  state: "current" | "superseded" | "withdrawn";
  hidden_pending_review: number;
  submitted_by: string | null;
  submitted_at: string;
};

export async function assessVersion(v: CodeVersionRow): Promise<CodeAssessment> {
  const verifs = await all<{ user_id: string; outcome: "worked" | "failed"; updated_at: string }>(
    "SELECT user_id, outcome, updated_at FROM code_verifications WHERE code_version_id = ?",
    v.id,
  );
  return assessCode(
    { state: v.state, hiddenPendingReview: !!v.hidden_pending_review, submittedAt: v.submitted_at, submittedBy: v.submitted_by },
    verifs.map((x) => ({ userId: x.user_id, outcome: x.outcome, at: x.updated_at })),
    getConfig().policy,
    now(),
  );
}

export function toPublicCode(v: CodeVersionRow, a: CodeAssessment): PublicCode {
  return {
    versionId: v.id,
    // The value is only ever serialized while the policy says it is visible.
    code: a.visible ? v.code : null,
    status: a.status,
    submittedAt: v.submitted_at,
    lastWorkedAt: a.lastWorkedAt,
    lastConfirmedAt: a.lastConfirmedAt,
    confirmations: a.confirmations,
    failuresSinceLastWorked: a.failuresSinceLastWorked,
    lastFailedAt: a.lastFailedAt,
    visible: a.visible,
  };
}

function codeAvailability(method: BathroomRow["access_method"], a: CodeAssessment | null): CodeAvailability {
  if (method === "no_code") return "no_code";
  if (method === "ask_staff") return "ask_staff";
  if (method === "code") return a?.visible ? "code_available" : "code_unknown";
  return a?.visible ? "code_available" : "unknown";
}

function emptyAmenities(): AmenitySummary {
  return Object.fromEntries(
    AMENITIES.map((a) => [a, { value: "unknown", supporting: 0, conflicting: 0, updatedAt: null }]),
  ) as AmenitySummary;
}

/** Batch-enrich bathroom rows into summaries (codes, ratings, amenities, reports). */
export async function summarize(rows: BathroomRow[]): Promise<BathroomSummary[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const list = inList(ids);

  const ratings = new Map(
    (await all<{ bathroom_id: string; n: number; s: number; cn: number; cs: number | null }>(
      `SELECT bathroom_id, COUNT(*) n, SUM(overall) s, COUNT(cleanliness) cn, SUM(cleanliness) cs
         FROM reviews WHERE moderation_state = 'visible' AND bathroom_id IN ${list.sql} GROUP BY bathroom_id`,
      ...list.params,
    )).map((r) => [r.bathroom_id, r]),
  );

  const codes = new Map(
    (await all<CodeVersionRow>(
      `SELECT id, bathroom_id, code, state, hidden_pending_review, submitted_by, submitted_at
         FROM access_code_versions WHERE state = 'current' AND bathroom_id IN ${list.sql}`,
      ...list.params,
    )).map((r) => [r.bathroom_id, r]),
  );
  const codeIds = [...codes.values()].map((c) => c.id);
  const verifsByVersion = new Map<string, { user_id: string; outcome: "worked" | "failed"; updated_at: string }[]>();
  if (codeIds.length) {
    const cl = inList(codeIds);
    for (const v of await all<{ code_version_id: string; user_id: string; outcome: "worked" | "failed"; updated_at: string }>(
      `SELECT code_version_id, user_id, outcome, updated_at FROM code_verifications WHERE code_version_id IN ${cl.sql}`,
      ...cl.params,
    )) {
      const arr = verifsByVersion.get(v.code_version_id) ?? [];
      arr.push(v);
      verifsByVersion.set(v.code_version_id, arr);
    }
  }

  const amenityRows = await all<{ bathroom_id: string; amenity: Amenity; value: "yes" | "no"; observed_at: string }>(
    `SELECT bathroom_id, amenity, value, observed_at FROM amenity_observations WHERE bathroom_id IN ${list.sql}
      ORDER BY observed_at DESC`,
    ...list.params,
  );
  const amenities = new Map<string, AmenitySummary>();
  for (const r of amenityRows) {
    const m = amenities.get(r.bathroom_id) ?? emptyAmenities();
    const s = m[r.amenity];
    if (s.value === "unknown") {
      s.value = r.value; // newest observation wins
      s.updatedAt = r.observed_at;
      s.supporting = 1;
    } else if (s.value === r.value) s.supporting++;
    else s.conflicting++;
    amenities.set(r.bathroom_id, m);
  }

  const closure = new Map(
    (await all<{ bathroom_id: string; n: number }>(
      `SELECT bathroom_id, COUNT(DISTINCT reporter_id) n FROM reports
        WHERE state = 'open' AND target_type = 'bathroom' AND reason IN ('closed_temporarily','closed_permanently')
          AND bathroom_id IN ${list.sql} GROUP BY bathroom_id`,
      ...list.params,
    )).map((r) => [r.bathroom_id, r.n]),
  );

  const venueIds = [...new Set(rows.map((r) => r.venue_id))];
  const vl = inList(venueIds);
  const siblings = new Map(
    (await all<{ venue_id: string; n: number }>(
      `SELECT venue_id, COUNT(*) n FROM bathrooms WHERE listing_status IN ('active','temporarily_unavailable')
         AND venue_id IN ${vl.sql} GROUP BY venue_id`,
      ...vl.params,
    )).map((r) => [r.venue_id, r.n]),
  );

  const live = await liveStatusFor(ids);

  const policy = getConfig().policy;
  const t = now();
  return rows.map((r) => {
    const rating = ratings.get(r.id);
    const ratingSummary: RatingSummary = {
      average: averageRating(rating?.s ?? 0, rating?.n ?? 0),
      count: rating?.n ?? 0,
      cleanlinessAverage: averageRating(rating?.cs ?? 0, rating?.cn ?? 0),
      cleanlinessCount: rating?.cn ?? 0,
      cleanlinessScore: cleanlinessEstimate(rating?.cs ?? 0, rating?.cn ?? 0),
      bayesian: bayesianRating(rating?.s ?? 0, rating?.n ?? 0),
    };
    const cv = codes.get(r.id);
    const assessment = cv
      ? assessCode(
          { state: cv.state, hiddenPendingReview: !!cv.hidden_pending_review, submittedAt: cv.submitted_at, submittedBy: cv.submitted_by },
          (verifsByVersion.get(cv.id) ?? []).map((x) => ({ userId: x.user_id, outcome: x.outcome, at: x.updated_at })),
          policy,
          t,
        )
      : null;
    const bathroomHours = parseHours(r.hours_json);
    const venueHours = parseHours(r.v_hours_json);
    return {
      id: r.id,
      ref: bathroomRef(r.id, r.v_name, r.label),
      venueId: r.venue_id,
      name: r.v_name,
      label: r.label,
      floor: r.floor,
      zone: r.zone,
      category: r.v_category,
      lat: r.lat,
      lng: r.lng,
      addressShort: [r.v_address_line, r.v_locality].filter(Boolean).join(", ") || null,
      accessType: r.access_type,
      purchaseRequired: r.purchase_required,
      feeStatus: r.fee_status,
      accessMethod: r.access_method,
      codeAvailability: codeAvailability(r.access_method, assessment),
      code:
        assessment && (r.access_method === "code" || r.access_method === "unknown")
          ? {
              status: assessment.status,
              lastWorkedAt: assessment.lastWorkedAt,
              recentlyWorking: isRecentlyWorking(assessment, policy.codeRecentDays, t),
            }
          : null,
      rating: ratingSummary,
      hours: bathroomHours ?? venueHours,
      hoursSource: bathroomHours ? "bathroom" : venueHours ? "venue" : null,
      timezone: r.v_timezone,
      amenities: amenities.get(r.id) ?? emptyAmenities(),
      listingStatus: r.listing_status,
      detailsConfirmedAt: r.details_confirmed_at,
      openClosureReports: closure.get(r.id) ?? 0,
      isSample: !!r.is_sample,
      siblingCount: siblings.get(r.venue_id) ?? 1,
      live: live.get(r.id) ?? null,
    } satisfies BathroomSummary;
  });
}

export type NearbyFilters = {
  openNow?: boolean;
  publicAccess?: boolean;
  noPurchase?: boolean;
  noCode?: boolean;
  recentCode?: boolean;
  minRating?: number | null;
  amenities?: Amenity[];
};

export function applyFilters(list: BathroomSummary[], f: NearbyFilters, at: Date = now()): BathroomSummary[] {
  return list.filter((b) => {
    if (f.openNow && (b.listingStatus !== "active" || openStatus(b.hours, b.timezone, at).state !== "open" || isOutOfService(b.live))) return false;
    if (f.publicAccess && b.accessType !== "public") return false;
    if (f.noPurchase && b.purchaseRequired !== "no") return false;
    if (f.noCode && b.accessMethod !== "no_code") return false;
    if (f.recentCode && !b.code?.recentlyWorking) return false;
    if (f.minRating && (b.rating.average == null || b.rating.average < f.minRating)) return false;
    // Amenity filters include only community-reported "yes"; unknown is excluded, never treated as yes.
    if (f.amenities?.some((a) => b.amenities[a].value !== "yes")) return false;
    return true;
  });
}

const MAX_SCAN = 1000;
const MAX_RESULTS = 150;

export async function nearby(bbox: BBox, filters: NearbyFilters, sort: SortMode) {
  const rows = await all<BathroomRow>(
    `${BATHROOM_SELECT}
      WHERE b.lat BETWEEN ? AND ? AND b.lng BETWEEN ? AND ?
        AND b.listing_status IN ('active','temporarily_unavailable')
      LIMIT ${MAX_SCAN + 1}`,
    bbox.south,
    bbox.north,
    bbox.west,
    bbox.east,
  );
  const center = bboxCenter(bbox);
  const scanned = rows.length;
  const summaries = applyFilters(await summarize(rows.slice(0, MAX_SCAN)), filters);
  // The server orders by distance to the *map center*; the client re-sorts by
  // distance to the person's location, which is never sent to the server.
  summaries.sort((a, b) =>
    sort === "rating"
      ? b.rating.bayesian - a.rating.bayesian || b.rating.count - a.rating.count
      : sort === "best"
        ? bestNearbyScore(haversineMeters(center, b), b.rating.cleanlinessScore) - liveRankPenalty(b.live) -
          (bestNearbyScore(haversineMeters(center, a), a.rating.cleanlinessScore) - liveRankPenalty(a.live))
        : haversineMeters(center, a) - haversineMeters(center, b),
  );
  return {
    results: summaries.slice(0, MAX_RESULTS),
    total: summaries.length,
    truncated: summaries.length > MAX_RESULTS || scanned > MAX_SCAN,
  };
}

export async function getRow(id: string): Promise<BathroomRow | undefined> {
  return await one<BathroomRow>(`${BATHROOM_SELECT} WHERE b.id = ?`, id);
}

export async function requireRow(id: string): Promise<BathroomRow> {
  const r = await getRow(id);
  if (!r || r.listing_status === "removed") throw notFound();
  return r;
}

type ReviewRow = {
  id: string;
  bathroom_id: string;
  user_id: string;
  overall: number;
  cleanliness: number | null;
  body: string | null;
  visit_date: string;
  obs_soap: "yes" | "no" | null;
  obs_paper: "yes" | "no" | null;
  obs_closed: number;
  moderation_state: ReviewDTO["moderationState"];
  is_sample: number;
  created_at: string;
  updated_at: string;
} & { a_display_name: string; a_avatar_hue: number; a_is_sample: number; a_deleted_at: string | null; a_email_verified_at: string | null };

export const REVIEW_SELECT = `
  SELECT r.*, u.display_name a_display_name, u.avatar_hue a_avatar_hue, u.is_sample a_is_sample, u.deleted_at a_deleted_at,
         u.email_verified_at a_email_verified_at
    FROM reviews r JOIN users u ON u.id = r.user_id`;

export function toReviewDTO(r: ReviewRow, viewerId: string | null): ReviewDTO {
  return {
    id: r.id,
    author: toAuthor({ id: r.user_id, display_name: r.a_display_name, avatar_hue: r.a_avatar_hue, is_sample: r.a_is_sample, deleted_at: r.a_deleted_at, email_verified_at: r.a_email_verified_at }),
    overall: r.overall,
    cleanliness: r.cleanliness,
    body: r.body,
    visitDate: r.visit_date,
    observations: { soap: r.obs_soap, toiletPaper: r.obs_paper, temporarilyClosed: !!r.obs_closed },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    moderationState: r.moderation_state,
    isSample: !!r.is_sample,
    isMine: viewerId === r.user_id,
  };
}

export const REVIEW_PAGE_SIZE = 10;

export async function listReviews(bathroomId: string, viewerId: string | null, cursor: string | null) {
  let sql = `${REVIEW_SELECT} WHERE r.bathroom_id = ? AND r.moderation_state = 'visible'`;
  const params: (string | number)[] = [bathroomId];
  if (cursor) {
    const [ts, id] = Buffer.from(cursor, "base64url").toString().split("|");
    sql += " AND (r.updated_at < ? OR (r.updated_at = ? AND r.id < ?))";
    params.push(ts, ts, id);
  }
  sql += ` ORDER BY r.updated_at DESC, r.id DESC LIMIT ${REVIEW_PAGE_SIZE + 1}`;
  const rows = await all<ReviewRow>(sql, ...params);
  const page = rows.slice(0, REVIEW_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    reviews: page.map((r) => toReviewDTO(r, viewerId)),
    nextCursor: rows.length > REVIEW_PAGE_SIZE && last ? Buffer.from(`${last.updated_at}|${last.id}`).toString("base64url") : null,
  };
}

export async function getMyReview(bathroomId: string, userId: string): Promise<ReviewDTO | null> {
  const r = await one<ReviewRow>(`${REVIEW_SELECT} WHERE r.bathroom_id = ? AND r.user_id = ?`, bathroomId, userId);
  return r ? toReviewDTO(r, userId) : null;
}

export async function getDetail(id: string, viewer: SessionUser | null): Promise<BathroomDetail> {
  const row = await getRow(id);
  const isModerator = viewer?.role === "moderator";
  if (!row || (row.listing_status === "removed" && !isModerator)) throw notFound();
  const [summary] = await summarize([row]);

  const cv = await one<CodeVersionRow>(
    `SELECT id, bathroom_id, code, state, hidden_pending_review, submitted_by, submitted_at
       FROM access_code_versions WHERE bathroom_id = ? AND state = 'current'`,
    id,
  );
  const currentCode = cv && row.access_method !== "no_code" && row.access_method !== "ask_staff" ? toPublicCode(cv, await assessVersion(cv)) : null;

  const dist = await all<{ overall: number; n: number }>(
    "SELECT overall, COUNT(*) n FROM reviews WHERE bathroom_id = ? AND moderation_state = 'visible' GROUP BY overall",
    id,
  );
  const ratingDistribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const d of dist) ratingDistribution[d.overall - 1] = d.n;

  const { reviews, nextCursor } = await listReviews(id, viewer?.id ?? null, null);
  const creator = row.created_by
    ? await one<AuthorRow>(`SELECT ${AUTHOR_COLS} FROM users WHERE id = ?`, row.created_by)
    : undefined;

  const siblings = await all<{ id: string; label: string | null; floor: string | null; zone: string | null; access_method: BathroomRow["access_method"] }>(
    `SELECT id, label, floor, zone, access_method FROM bathrooms WHERE venue_id = ? AND id != ?
       AND listing_status IN ('active','temporarily_unavailable') ORDER BY created_at`,
    row.venue_id,
    id,
  );

  const since = new Date(now().getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const obs = await one<{ soap_no: number; paper_no: number; closed: number }>(
    `SELECT COUNT(*) FILTER (WHERE obs_soap = 'no') soap_no, COUNT(*) FILTER (WHERE obs_paper = 'no') paper_no, COALESCE(SUM(obs_closed), 0) closed
       FROM reviews WHERE bathroom_id = ? AND moderation_state = 'visible' AND visit_date >= ?`,
    id,
    since,
  );

  let myVerification: BathroomDetail["viewer"]["myVerification"] = null;
  let mine: BathroomDetail["viewer"]["myCheckin"] = null;
  let saved = false;
  let myReview: ReviewDTO | null = null;
  if (viewer) {
    saved = !!await one("SELECT 1 FROM saved_bathrooms WHERE user_id = ? AND bathroom_id = ?", viewer.id, id);
    myReview = await getMyReview(id, viewer.id);
    mine = await myCheckin(id, viewer.id);
    if (cv) {
      const v = await one<{ outcome: "worked" | "failed"; updated_at: string }>(
        "SELECT outcome, updated_at FROM code_verifications WHERE code_version_id = ? AND user_id = ?",
        cv.id,
        viewer.id,
      );
      if (v) myVerification = { versionId: cv.id, outcome: v.outcome, at: v.updated_at };
    }
  }

  let mergedIntoRef: string | null = null;
  if (row.merged_into_id) {
    const target = await getRow(row.merged_into_id);
    if (target) mergedIntoRef = bathroomRef(target.id, target.v_name, target.label);
  }

  return {
    ...summary,
    venue: {
      id: row.venue_id,
      name: row.v_name,
      category: row.v_category,
      addressLine: row.v_address_line,
      locality: row.v_locality,
      region: row.v_region,
      postalCode: row.v_postal_code,
      countryCode: row.v_country_code,
      lat: row.v_lat,
      lng: row.v_lng,
      hours: parseHours(row.v_hours_json),
      hoursUpdatedAt: row.v_hours_updated_at,
    },
    bathroomHours: parseHours(row.hours_json),
    findingInstructions: row.finding_instructions,
    indoor: { floor: row.floor, zone: row.zone, entrance: row.entrance, steps: parseSteps(row.steps_json) },
    fee: { status: row.fee_status, amountMinor: row.fee_amount_minor, currency: row.fee_currency, note: row.fee_note },
    statusNote: row.status_note,
    mergedIntoRef,
    currentCode,
    ratingDistribution,
    reviews,
    reviewsNextCursor: nextCursor,
    createdAt: row.created_at,
    createdBy: creator ? toAuthor(creator) : null,
    siblings: siblings
      .map((s) => ({ id: s.id, ref: bathroomRef(s.id, row.v_name, s.label), label: s.label, floor: s.floor, zone: s.zone, accessMethod: s.access_method }))
      .sort((a, b) => compareFloors(a.floor, b.floor)),
    venueRef: venueRef(row.venue_id, row.v_name),
    usualTimes: await usualTimesFor(id, row.v_timezone),
    recentObservations: { soapNo: obs?.soap_no ?? 0, paperNo: obs?.paper_no ?? 0, closedReports: obs?.closed ?? 0, since },
    viewer: { signedIn: !!viewer, saved, myReview, myVerification, myCheckin: mine, isModerator },
  };
}

/** A venue and all its listed bathrooms, lowest floor first. */
export async function getVenue(venueId: string): Promise<VenueDetail> {
  const v = await one<{
    id: string;
    name: string;
    category: VenueDetail["category"];
    address_line: string | null;
    locality: string | null;
    lat: number;
    lng: number;
    timezone: string;
    hours_json: string | null;
    is_sample: number;
  }>("SELECT id, name, category, address_line, locality, lat, lng, timezone, hours_json, is_sample FROM venues WHERE id = ?", venueId);
  if (!v) throw notFound("That place");
  const rows = await all<BathroomRow>(
    `${BATHROOM_SELECT} WHERE b.venue_id = ? AND b.listing_status IN ('active','temporarily_unavailable') ORDER BY b.created_at`,
    venueId,
  );
  if (!rows.length) throw notFound("That place");
  const bathrooms = (await summarize(rows)).sort((a, b) => compareFloors(a.floor, b.floor));
  return {
    id: v.id,
    ref: venueRef(v.id, v.name),
    name: v.name,
    category: v.category,
    addressLine: v.address_line,
    locality: v.locality,
    lat: v.lat,
    lng: v.lng,
    timezone: v.timezone,
    hours: parseHours(v.hours_json),
    isSample: !!v.is_sample,
    bathrooms,
  };
}

/** Local search over Stall's own venues (works with no external geocoder). */
export async function searchVenues(q: string, limit = 6) {
  const like = `%${q.toLowerCase().replace(/[%_]/g, "")}%`;
  return await all<{ id: string; v_name: string; label: string | null; lat: number; lng: number; v_address_line: string | null; v_locality: string | null }>(
    `SELECT b.id, v.name v_name, b.label, b.lat, b.lng, v.address_line v_address_line, v.locality v_locality
       FROM bathrooms b JOIN venues v ON v.id = b.venue_id
      WHERE b.listing_status IN ('active','temporarily_unavailable')
        AND (lower(v.name) LIKE ? OR lower(coalesce(b.label,'')) LIKE ? OR lower(coalesce(v.address_line,'')) LIKE ?)
      ORDER BY (lower(v.name) LIKE ?) DESC, v.name LIMIT ?`,
    like,
    like,
    like,
    `${q.toLowerCase()}%`,
    limit,
  );
}
