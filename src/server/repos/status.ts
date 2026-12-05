import "server-only";
import {
  CHECKIN_EDIT_WINDOW_MIN,
  CHECKIN_RETENTION_HOURS,
  CHECKIN_TTL_MIN,
  MAX_CHECKIN_TTL_MIN,
  liveStatus,
  type Checkin,
  type CheckinState,
  type LiveStatus,
  type Wait,
} from "@/domain/liveStatus";
import type { BathroomDetail, SessionUser } from "@/domain/types";
import { all, newId, now, one, run, tx } from "../db";
import { badRequest } from "../errors";
import { requireRow } from "./bathrooms";
import { inList } from "./rows";

const minutesBefore = (t: Date, m: number) => new Date(t.getTime() - m * 60_000).toISOString();

/** Live status for each bathroom that has recent check-ins. */
export async function liveStatusFor(bathroomIds: string[]): Promise<Map<string, LiveStatus>> {
  const out = new Map<string, LiveStatus>();
  if (!bathroomIds.length) return out;
  const t = now();
  const list = inList(bathroomIds);
  const rows = await all<{ bathroom_id: string; user_id: string; state: CheckinState; wait: Wait | null; updated_at: string; verified: number }>(
    `SELECT s.bathroom_id, s.user_id, s.state, s.wait, s.updated_at,
            CASE WHEN u.email_verified_at IS NOT NULL AND u.deleted_at IS NULL THEN 1 ELSE 0 END verified
       FROM status_checkins s JOIN users u ON u.id = s.user_id
      WHERE s.bathroom_id IN ${list.sql} AND s.updated_at >= ?`,
    ...list.params,
    minutesBefore(t, MAX_CHECKIN_TTL_MIN),
  );
  const byBathroom = new Map<string, Checkin[]>();
  for (const r of rows) {
    const arr = byBathroom.get(r.bathroom_id) ?? [];
    arr.push({ userId: r.user_id, state: r.state, wait: r.wait, at: r.updated_at, verified: !!r.verified });
    byBathroom.set(r.bathroom_id, arr);
  }
  for (const [id, checkins] of byBathroom) {
    const s = liveStatus(checkins, t);
    if (s) out.set(id, s);
  }
  return out;
}

/** The person's own check-in, while it still counts. */
export async function myCheckin(bathroomId: string, userId: string): Promise<BathroomDetail["viewer"]["myCheckin"]> {
  const r = await one<{ state: CheckinState; wait: Wait | null; updated_at: string }>(
    `SELECT state, wait, updated_at FROM status_checkins WHERE bathroom_id = ? AND user_id = ?
      ORDER BY updated_at DESC LIMIT 1`,
    bathroomId,
    userId,
  );
  if (!r || r.updated_at < minutesBefore(now(), CHECKIN_TTL_MIN[r.state])) return null;
  return { state: r.state, wait: r.wait, at: r.updated_at };
}

/**
 * Record "Was it usable?". A second answer from the same person within a few
 * minutes replaces their first (to fix a mis-tap or add the line length)
 * instead of counting twice. A line length only means something if it worked.
 */
export async function checkIn(user: SessionUser, bathroomId: string, input: { state: CheckinState; wait?: Wait | null }) {
  const row = await requireRow(bathroomId);
  if (row.listing_status === "merged" || row.listing_status === "permanently_closed")
    throw badRequest("This listing is closed or merged, so it can't take check-ins.");
  const wait = input.state === "working" ? (input.wait ?? null) : null;
  const t = now();
  const ts = t.toISOString();

  await tx(async () => {
    const recent = await one<{ id: string }>(
      `SELECT id FROM status_checkins WHERE user_id = ? AND bathroom_id = ? AND updated_at >= ?
        ORDER BY updated_at DESC LIMIT 1`,
      user.id,
      bathroomId,
      minutesBefore(t, CHECKIN_EDIT_WINDOW_MIN),
    );
    if (recent) {
      await run("UPDATE status_checkins SET state = ?, wait = ?, updated_at = ? WHERE id = ?", input.state, wait, ts, recent.id);
    } else {
      await run(
        "INSERT INTO status_checkins (id, bathroom_id, user_id, state, wait, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        newId(),
        bathroomId,
        user.id,
        input.state,
        wait,
        ts,
        ts,
      );
    }
    // Keep only a day of check-ins: old ones say nothing about now and only reveal where people were.
    await run("DELETE FROM status_checkins WHERE updated_at < ?", minutesBefore(t, CHECKIN_RETENTION_HOURS * 60));
  });

  return {
    live: (await liveStatusFor([bathroomId])).get(bathroomId) ?? null,
    myCheckin: { state: input.state, wait, at: ts },
  };
}
