/**
 * Usual times: how long the line tends to be at each hour, learned from
 * live-status check-ins. When a check-in is deleted (after a day), only its
 * hour of the week and its answer are kept, added to per-bathroom totals with
 * no account and no date. Pure functions, shared by server and client.
 */
import { DateTime } from "luxon";
import { isValidTimezone } from "./hours";
import type { CheckinState, Wait } from "./liveStatus";

/** Show nothing until a bathroom has this many line reports in total. */
export const MIN_WAIT_REPORTS = 8;
/** An hour needs this many reports before it gets a bar. Fewer reveal too much and mean too little. */
export const MIN_HOUR_REPORTS = 3;
/** An hour is "often not usable" when at least this share of its reports said so. */
const UNUSABLE_SHARE = 0.5;

export const DAY_GROUPS = ["weekday", "weekend"] as const;
export type DayGroup = (typeof DAY_GROUPS)[number];
export const DAY_GROUP_LABELS: Record<DayGroup, string> = { weekday: "Weekdays", weekend: "Weekends" };

/** Stored totals for one bathroom, day of week (1 = Monday … 7 = Sunday) and hour (0–23), in the venue's time. */
export type HourCounts = {
  dow: number;
  hour: number;
  reports: number;
  problems: number;
  waitNone: number;
  waitShort: number;
  waitLong: number;
};

export type HourUsual = {
  hour: number;
  /** null when there aren't enough line reports for this hour. */
  level: Wait | null;
  /** 0 (no line) to 2 (long line), averaged. */
  score: number | null;
  /** At least half the reports at this hour said it wasn't usable. */
  oftenUnusable: boolean;
};

export type UsualTimes = {
  waitReports: number;
  groups: Record<DayGroup, HourUsual[]>;
  /** Today's group and the current hour, in the venue's time. */
  now: { group: DayGroup; hour: number };
};

const SCORE: Record<Wait, number> = { none: 0, short: 1, long: 2 };

export function levelFor(score: number): Wait {
  return score < 0.5 ? "none" : score < 1.25 ? "short" : "long";
}

export function dayGroupOf(dow: number): DayGroup {
  return dow >= 6 ? "weekend" : "weekday";
}

/** Day of week and hour of a moment in the venue's timezone. */
export function hourOfWeek(at: string | Date, timezone: string): { dow: number; hour: number } {
  const tz = isValidTimezone(timezone) ? timezone : "UTC";
  const d = (typeof at === "string" ? DateTime.fromISO(at, { zone: "utc" }) : DateTime.fromJSDate(at)).setZone(tz);
  return { dow: d.weekday, hour: d.hour };
}

/** What one check-in adds to its hour's totals. */
export function countsFor(state: CheckinState, wait: Wait | null): Omit<HourCounts, "dow" | "hour"> {
  return {
    reports: 1,
    problems: state === "working" ? 0 : 1,
    waitNone: wait === "none" ? 1 : 0,
    waitShort: wait === "short" ? 1 : 0,
    waitLong: wait === "long" ? 1 : 0,
  };
}

/** The pattern for a bathroom, or null when there isn't enough to say anything. */
export function usualTimes(rows: HourCounts[], timezone: string, at: Date): UsualTimes | null {
  const waitReports = rows.reduce((s, r) => s + r.waitNone + r.waitShort + r.waitLong, 0);
  if (waitReports < MIN_WAIT_REPORTS) return null;

  const sum = (group: DayGroup, hour: number) => {
    const t = { reports: 0, problems: 0, none: 0, short: 0, long: 0 };
    for (const r of rows) {
      if (r.hour !== hour || dayGroupOf(r.dow) !== group) continue;
      t.reports += r.reports;
      t.problems += r.problems;
      t.none += r.waitNone;
      t.short += r.waitShort;
      t.long += r.waitLong;
    }
    return t;
  };

  const groups = {} as Record<DayGroup, HourUsual[]>;
  for (const g of DAY_GROUPS) {
    groups[g] = Array.from({ length: 24 }, (_, hour) => {
      const t = sum(g, hour);
      const n = t.none + t.short + t.long;
      const score = n >= MIN_HOUR_REPORTS ? (t.short * SCORE.short + t.long * SCORE.long) / n : null;
      return {
        hour,
        level: score == null ? null : levelFor(score),
        score: score == null ? null : Math.round(score * 100) / 100,
        oftenUnusable: t.reports >= MIN_HOUR_REPORTS && t.problems / t.reports >= UNUSABLE_SHARE,
      };
    });
  }
  const { dow, hour } = hourOfWeek(at, timezone);
  return { waitReports, groups, now: { group: dayGroupOf(dow), hour } };
}

/** The usual line at this hour, if known. */
export function usualNow(u: UsualTimes | null | undefined): HourUsual | null {
  if (!u) return null;
  const h = u.groups[u.now.group][u.now.hour];
  return h.level || h.oftenUnusable ? h : null;
}

/** The longest run of hours sharing the day's worst line, e.g. 12–2 pm. Null if the line is never more than "none". */
export function busiestWindow(hours: HourUsual[]): { from: number; to: number; level: Wait } | null {
  const max = Math.max(-1, ...hours.map((h) => (h.score == null ? -1 : SCORE[h.level!])));
  if (max <= 0) return null;
  let best: { from: number; to: number } | null = null;
  let start: number | null = null;
  for (let h = 0; h <= 24; h++) {
    const hit = h < 24 && hours[h].level != null && SCORE[hours[h].level!] === max;
    if (hit && start == null) start = h;
    if (!hit && start != null) {
      if (!best || h - start > best.to - best.from) best = { from: start, to: h };
      start = null;
    }
  }
  return best && { ...best, level: max === 2 ? "long" : "short" };
}

/** "9 am", "12 pm", "midnight". */
export function hourLabel(h: number): string {
  const x = ((h % 24) + 24) % 24;
  if (x === 0) return "midnight";
  if (x === 12) return "12 pm";
  return x < 12 ? `${x} am` : `${x - 12} pm`;
}

/** "12–2 pm", "11 am–1 pm", "10–11 pm". `to` is exclusive. */
export function hourRange(from: number, to: number): string {
  const a = hourLabel(from);
  const b = hourLabel(to);
  const am = (h: number) => h % 24 < 12;
  if (from % 24 !== 0 && to % 24 !== 0 && am(from) === am(to)) return `${a.split(" ")[0]}–${b}`;
  return `${a}–${b}`;
}

export const USUAL_LABELS: Record<Wait, string> = {
  none: "Usually no line",
  short: "Usually a short line",
  long: "Usually a long line",
};
