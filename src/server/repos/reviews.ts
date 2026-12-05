import "server-only";
import type { ReviewDTO, SessionUser } from "@/domain/types";
import type { ReviewInput } from "@/domain/validation";
import { newId, nowIso, one, run, tx } from "../db";
import { badRequest } from "../errors";
import { getMyReview, requireRow } from "./bathrooms";

/**
 * One active review per person per bathroom. Saving again updates the review
 * (and visit date) instead of adding another. Moderation state is preserved:
 * editing never un-hides a review a moderator removed.
 */
export async function upsertReview(user: SessionUser, bathroomId: string, input: ReviewInput): Promise<{ review: ReviewDTO; created: boolean }> {
  return await tx(async () => {
    const row = await requireRow(bathroomId);
    if (row.listing_status === "merged") throw badRequest("This listing was merged into another one. Rate that listing instead.");
    const t = nowIso();
    const existed = !!await one("SELECT 1 FROM reviews WHERE bathroom_id = ? AND user_id = ?", bathroomId, user.id);
    await run(
      `INSERT INTO reviews (id, bathroom_id, user_id, overall, cleanliness, body, visit_date, obs_soap, obs_paper, obs_closed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (bathroom_id, user_id) DO UPDATE SET
         overall = excluded.overall, cleanliness = excluded.cleanliness, body = excluded.body,
         visit_date = excluded.visit_date, obs_soap = excluded.obs_soap, obs_paper = excluded.obs_paper,
         obs_closed = excluded.obs_closed, updated_at = excluded.updated_at`,
      newId(),
      bathroomId,
      user.id,
      input.overall,
      input.cleanliness ?? null,
      input.body ?? null,
      input.visitDate,
      input.observations.soap ?? null,
      input.observations.toiletPaper ?? null,
      input.observations.temporarilyClosed ? 1 : 0,
      t,
      t,
    );
    return { review: (await getMyReview(bathroomId, user.id))!, created: !existed };
  });
}

/** Authors can delete only their own review; the WHERE clause enforces it. */
export async function deleteReview(user: SessionUser, bathroomId: string): Promise<boolean> {
  return await tx(async () => (await run("DELETE FROM reviews WHERE bathroom_id = ? AND user_id = ?", bathroomId, user.id)).changes > 0);
}
