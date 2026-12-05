import "server-only";
import type { BathroomSummary, ReviewDTO, SessionUser } from "@/domain/types";
import { all, nowIso, one, run, tx } from "../db";
import { notFound } from "../errors";
import { bathroomRef } from "@/domain/text";
import { BATHROOM_SELECT, type BathroomRow } from "./rows";
import { REVIEW_SELECT, requireRow, summarize, toReviewDTO } from "./bathrooms";

export function saveBathroom(user: SessionUser, bathroomId: string) {
  requireRow(bathroomId);
  run(
    "INSERT INTO saved_bathrooms (user_id, bathroom_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
    user.id,
    bathroomId,
    nowIso(),
  );
}

export function unsaveBathroom(user: SessionUser, bathroomId: string) {
  // Scoped to the signed-in user: nobody can remove another person's saved item.
  run("DELETE FROM saved_bathrooms WHERE user_id = ? AND bathroom_id = ?", user.id, bathroomId);
}

export function listSaved(user: SessionUser): BathroomSummary[] {
  const rows = all<BathroomRow>(
    `${BATHROOM_SELECT} JOIN saved_bathrooms s ON s.bathroom_id = b.id
      WHERE s.user_id = ? AND b.listing_status != 'removed' ORDER BY s.created_at DESC LIMIT 200`,
    user.id,
  );
  return summarize(rows);
}

export type Contributions = {
  counts: { bathrooms: number; reviews: number; codes: number; verifications: number; edits: number; total: number };
  bathrooms: BathroomSummary[];
  reviews: (ReviewDTO & { bathroomRef: string; bathroomName: string })[];
};

/** The signed-in person's own contribution history. Not public. */
export function contributions(user: SessionUser): Contributions {
  const n = (sql: string) => one<{ n: number }>(sql, user.id)!.n;
  const counts = {
    bathrooms: n("SELECT COUNT(*) n FROM bathrooms WHERE created_by = ?"),
    reviews: n("SELECT COUNT(*) n FROM reviews WHERE user_id = ?"),
    codes: n("SELECT COUNT(*) n FROM access_code_versions WHERE submitted_by = ?"),
    verifications: n("SELECT COUNT(*) n FROM code_verifications WHERE user_id = ?"),
    edits: n("SELECT COUNT(*) n FROM edit_suggestions WHERE user_id = ?"),
    total: 0,
  };
  counts.total = counts.bathrooms + counts.reviews + counts.codes + counts.verifications + counts.edits;
  const bathrooms = summarize(
    all<BathroomRow>(`${BATHROOM_SELECT} WHERE b.created_by = ? AND b.listing_status != 'removed' ORDER BY b.created_at DESC LIMIT 50`, user.id),
  );
  const reviewRows = all<Parameters<typeof toReviewDTO>[0] & { b_name: string; b_label: string | null }>(
    `SELECT x.*, v.name b_name, b.label b_label FROM (${REVIEW_SELECT} WHERE r.user_id = ?) x
       JOIN bathrooms b ON b.id = x.bathroom_id JOIN venues v ON v.id = b.venue_id
      ORDER BY x.updated_at DESC LIMIT 50`,
    user.id,
  );
  return {
    counts,
    bathrooms,
    reviews: reviewRows.map((r) => ({
      ...toReviewDTO(r, user.id),
      bathroomRef: bathroomRef(r.bathroom_id, r.b_name, r.b_label),
      bathroomName: r.b_label ? `${r.b_name} · ${r.b_label}` : r.b_name,
    })),
  };
}

export function updateProfile(user: SessionUser, input: { displayName?: string; avatarHue?: number }) {
  const row = one<{ id: string }>("SELECT id FROM users WHERE id = ? AND deleted_at IS NULL", user.id);
  if (!row) throw notFound("Your account");
  run(
    "UPDATE users SET display_name = coalesce(?, display_name), avatar_hue = coalesce(?, avatar_hue), updated_at = ? WHERE id = ?",
    input.displayName ?? null,
    input.avatarHue ?? null,
    nowIso(),
    user.id,
  );
}

/**
 * Account deletion (documented in docs/POLICIES.md):
 *  - Removes personal information: email, password hash, display name, sessions, saved bathrooms.
 *  - Deletes the person's reviews (their personal writing) — aggregates update immediately.
 *  - Keeps community facts (bathrooms, codes, code confirmations, amenity reports, edit history)
 *    attributed to "Former contributor" so the map stays useful.
 * Runs synchronously in one transaction; when this returns, it is done.
 */
export function deleteAccount(user: SessionUser) {
  tx(() => {
    run("DELETE FROM sessions WHERE user_id = ?", user.id);
    run("DELETE FROM saved_bathrooms WHERE user_id = ?", user.id);
    run("DELETE FROM reviews WHERE user_id = ?", user.id);
    run(
      `UPDATE users SET email = NULL, password_hash = NULL, display_name = 'Former contributor', role = 'member',
              deleted_at = ?, updated_at = ? WHERE id = ?`,
      nowIso(),
      nowIso(),
      user.id,
    );
  });
}
