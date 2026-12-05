/**
 * Weekly opening hours evaluated in the venue's IANA timezone (via Luxon, which
 * handles daylight-saving transitions). Hours are an MVP weekly schedule;
 * holiday exceptions are not modeled and the UI says so.
 *
 * Format: { mon: [["07:00","19:00"]], tue: [], ... }
 *   - `null` hours  => unknown (never treated as open or closed)
 *   - []            => closed all day
 *   - close < open  => overnight interval that ends the next day
 *   - ["00:00","24:00"] => open all day
 */
import { DateTime, IANAZone } from "luxon";

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABELS: Record<Day, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};
export type Interval = [string, string];
export type WeeklyHours = Record<Day, Interval[]>;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/;

export function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function isValidTimezone(tz: string): boolean {
  return typeof tz === "string" && tz.length > 0 && IANAZone.isValidZone(tz);
}

export function validateHours(h: unknown): h is WeeklyHours {
  if (!h || typeof h !== "object") return false;
  const rec = h as Record<string, unknown>;
  for (const d of DAYS) {
    const list = rec[d];
    if (!Array.isArray(list) || list.length > 4) return false;
    for (const iv of list) {
      if (!Array.isArray(iv) || iv.length !== 2) return false;
      const [o, c] = iv;
      if (typeof o !== "string" || typeof c !== "string") return false;
      if (!TIME_RE.test(o) || !TIME_RE.test(c) || o === "24:00") return false;
      if (o === c) return false;
    }
  }
  return Object.keys(rec).every((k) => (DAYS as readonly string[]).includes(k));
}

export type OpenStatus =
  | { state: "unknown" }
  | { state: "open"; allDay: boolean; closesAt: string | null; closesDay: Day | null }
  | { state: "closed"; opensAt: string | null; opensDay: Day | null; closedToday: boolean };

function dayAt(index: number): Day {
  return DAYS[((index % 7) + 7) % 7];
}

/** Evaluate "open now" for the given schedule in the venue's timezone. */
export function openStatus(hours: WeeklyHours | null, timezone: string, now: Date = new Date()): OpenStatus {
  if (!hours || !isValidTimezone(timezone)) return { state: "unknown" };
  const local = DateTime.fromJSDate(now, { zone: timezone });
  const todayIdx = local.weekday - 1; // 0 = Monday
  const minute = local.hour * 60 + local.minute;
  const today = hours[dayAt(todayIdx)];
  const yesterday = hours[dayAt(todayIdx - 1)];

  // Is the place inside an interval that started yesterday and runs past midnight?
  for (const [o, c] of yesterday) {
    const om = toMinutes(o);
    const cm = toMinutes(c);
    if (cm <= om && minute < cm) {
      return { state: "open", allDay: false, closesAt: c, closesDay: dayAt(todayIdx) };
    }
  }
  for (const [o, c] of today) {
    const om = toMinutes(o);
    const cm = toMinutes(c);
    if (cm > om) {
      if (minute >= om && minute < cm) {
        if (om === 0 && cm === 1440) {
          return { state: "open", allDay: true, ...findClosing(hours, todayIdx) };
        }
        if (cm === 1440) {
          // Runs to midnight: check whether tomorrow continues from 00:00.
          const tomorrow = hours[dayAt(todayIdx + 1)];
          const continues = tomorrow.find(([to]) => to === "00:00");
          if (continues) return { state: "open", allDay: false, closesAt: continues[1], closesDay: dayAt(todayIdx + 1) };
        }
        return { state: "open", allDay: false, closesAt: c === "24:00" ? "00:00" : c, closesDay: dayAt(todayIdx) };
      }
    } else if (minute >= om) {
      return { state: "open", allDay: false, closesAt: c, closesDay: dayAt(todayIdx + 1) };
    }
  }

  // Closed: find the next opening within a week.
  const laterToday = today
    .map(([o]) => o)
    .filter((o) => toMinutes(o) > minute)
    .sort();
  if (laterToday.length) return { state: "closed", opensAt: laterToday[0], opensDay: dayAt(todayIdx), closedToday: false };
  for (let i = 1; i <= 7; i++) {
    const list = hours[dayAt(todayIdx + i)];
    if (list.length) {
      const first = list.map(([o]) => o).sort()[0];
      return { state: "closed", opensAt: first, opensDay: dayAt(todayIdx + i), closedToday: today.length === 0 };
    }
  }
  return { state: "closed", opensAt: null, opensDay: null, closedToday: true };
}

function findClosing(hours: WeeklyHours, todayIdx: number): { closesAt: string | null; closesDay: Day | null } {
  for (let i = 1; i <= 7; i++) {
    const list = hours[dayAt(todayIdx + i)];
    const fullDay = list.some(([o, c]) => o === "00:00" && c === "24:00");
    if (!fullDay) {
      const fromMidnight = list.find(([o]) => o === "00:00");
      return { closesAt: fromMidnight ? fromMidnight[1] : "00:00", closesDay: dayAt(todayIdx + i) };
    }
  }
  return { closesAt: null, closesDay: null };
}

export function formatTime(t: string): string {
  const m = toMinutes(t) % 1440;
  const h = Math.floor(m / 60);
  const min = m % 60;
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return min === 0 ? `${h12} ${suffix}` : `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

export function describeOpenStatus(s: OpenStatus, todayDay?: Day): string {
  switch (s.state) {
    case "unknown":
      return "Hours not added yet";
    case "open":
      if (s.allDay && !s.closesAt) return "Open 24 hours";
      return s.closesAt ? `Open · closes ${formatTime(s.closesAt)}` : "Open now";
    case "closed":
      if (!s.opensAt || !s.opensDay) return "Closed";
      if (s.opensDay === todayDay) return `Closed · opens ${formatTime(s.opensAt)}`;
      return `Closed · opens ${DAY_LABELS[s.opensDay].slice(0, 3)} ${formatTime(s.opensAt)}`;
  }
}

export function currentDayIn(timezone: string, now: Date = new Date()): Day {
  const tz = isValidTimezone(timezone) ? timezone : "UTC";
  return DAYS[DateTime.fromJSDate(now, { zone: tz }).weekday - 1];
}

export function formatIntervals(list: Interval[]): string {
  if (!list.length) return "Closed";
  if (list.length === 1 && list[0][0] === "00:00" && list[0][1] === "24:00") return "Open 24 hours";
  return list.map(([o, c]) => `${formatTime(o)} – ${formatTime(c)}`).join(", ");
}

export function emptyWeek(): WeeklyHours {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
}

export function uniformWeek(open: string, close: string): WeeklyHours {
  const w = emptyWeek();
  for (const d of DAYS) w[d] = [[open, close]];
  return w;
}
