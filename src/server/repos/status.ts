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
import { countsFor, hourOfWeek, usualTimes, type HourCounts, type UsualTimes } from "@/domain/usualTimes";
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
    await expireCheckins(t);
  });

  return {
    live: (await liveStatusFor([bathroomId])).get(bathroomId) ?? null,
    myCheckin: { state: input.state, wait, at: ts },
  };
}

const PATTERN_COLS = ["reports", "problems", "wait_none", "wait_short", "wait_long"] as const;
const ADD_COUNTS = PATTERN_COLS.map((c) => `${c} = checkin_patterns.${c} + excluded.${c}`).join(", ");

/** Add totals to a bathroom's hour of the week. */
async function addToPattern(bathroomId: string, c: HourCounts) {
  await run(
    `INSERT INTO checkin_patterns (bathroom_id, dow, hour, ${PATTERN_COLS.join(", ")}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (bathroom_id, dow, hour) DO UPDATE SET ${ADD_COUNTS}`,
    bathroomId,
    c.dow,
    c.hour,
    c.reports,
    c.problems,
    c.waitNone,
    c.waitShort,
    c.waitLong,
  );
}

/**
 * Keep only a day of check-ins: old ones say nothing about now and only
 * reveal where people were. Before deleting, fold each into its bathroom's
 * usual-times totals as just an hour of the week and an answer.
 */
export async function expireCheckins(t: Date = now()) {
  const cutoff = minutesBefore(t, CHECKIN_RETENTION_HOURS * 60);
  const old = await all<{ bathroom_id: string; state: CheckinState; wait: Wait | null; updated_at: string; timezone: string }>(
    `SELECT s.bathroom_id, s.state, s.wait, s.updated_at, v.timezone
       FROM status_checkins s JOIN bathrooms b ON b.id = s.bathroom_id JOIN venues v ON v.id = b.venue_id
      WHERE s.updated_at < ?`,
    cutoff,
  );
  const totals = new Map<string, { bathroomId: string } & HourCounts>();
  for (const r of old) {
    const { dow, hour } = hourOfWeek(r.updated_at, r.timezone);
    const key = `${r.bathroom_id}|${dow}|${hour}`;
    const add = countsFor(r.state, r.wait);
    const cur = totals.get(key) ?? { bathroomId: r.bathroom_id, dow, hour, reports: 0, problems: 0, waitNone: 0, waitShort: 0, waitLong: 0 };
    cur.reports += add.reports;
    cur.problems += add.problems;
    cur.waitNone += add.waitNone;
    cur.waitShort += add.waitShort;
    cur.waitLong += add.waitLong;
    totals.set(key, cur);
  }
  for (const c of totals.values()) await addToPattern(c.bathroomId, c);
  await run("DELETE FROM status_checkins WHERE updated_at < ?", cutoff);
}

/** A duplicate's usual-times totals move to the listing it was merged into. */
export async function mergePatterns(sourceId: string, targetId: string) {
  await run(
    `INSERT INTO checkin_patterns (bathroom_id, dow, hour, ${PATTERN_COLS.join(", ")})
     SELECT ?, dow, hour, ${PATTERN_COLS.join(", ")} FROM checkin_patterns WHERE bathroom_id = ?
     ON CONFLICT (bathroom_id, dow, hour) DO UPDATE SET ${ADD_COUNTS}`,
    targetId,
    sourceId,
  );
  await run("DELETE FROM checkin_patterns WHERE bathroom_id = ?", sourceId);
}

/** Usual line lengths by hour, once there are enough reports. */
export async function usualTimesFor(bathroomId: string, timezone: string): Promise<UsualTimes | null> {
  const rows = await all<{ dow: number; hour: number; reports: number; problems: number; wait_none: number; wait_short: number; wait_long: number }>(
    `SELECT dow, hour, ${PATTERN_COLS.join(", ")} FROM checkin_patterns WHERE bathroom_id = ?`,
    bathroomId,
  );
  return usualTimes(
    rows.map((r) => ({
      dow: Number(r.dow),
      hour: Number(r.hour),
      reports: Number(r.reports),
      problems: Number(r.problems),
      waitNone: Number(r.wait_none),
      waitShort: Number(r.wait_short),
      waitLong: Number(r.wait_long),
    })),
    timezone,
    now(),
  );
}
