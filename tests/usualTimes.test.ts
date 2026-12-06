import { describe, expect, it } from "vitest";
import {
  busiestWindow,
  countsFor,
  hourLabel,
  hourOfWeek,
  hourRange,
  MIN_WAIT_REPORTS,
  usualNow,
  usualTimes,
  type HourCounts,
} from "@/domain/usualTimes";

const row = (dow: number, hour: number, w: { none?: number; short?: number; long?: number; problems?: number }): HourCounts => {
  const waits = (w.none ?? 0) + (w.short ?? 0) + (w.long ?? 0);
  return { dow, hour, reports: waits + (w.problems ?? 0), problems: w.problems ?? 0, waitNone: w.none ?? 0, waitShort: w.short ?? 0, waitLong: w.long ?? 0 };
};
// Wednesday 2026-12-02, 12:30 in Los Angeles.
const WED_NOON = new Date("2026-12-02T20:30:00Z");
const TZ = "America/Los_Angeles";

describe("usual times", () => {
  it("buckets a moment by the venue's day and hour", () => {
    expect(hourOfWeek("2026-12-02T20:30:00.000Z", TZ)).toEqual({ dow: 3, hour: 12 });
    expect(hourOfWeek("2026-12-06T07:10:00.000Z", TZ)).toEqual({ dow: 6, hour: 23 });
    expect(hourOfWeek("2026-12-02T20:30:00.000Z", "Not/AZone")).toEqual({ dow: 3, hour: 20 });
  });

  it("counts a check-in's answer, not who sent it", () => {
    expect(countsFor("working", "long")).toEqual({ reports: 1, problems: 0, waitNone: 0, waitShort: 0, waitLong: 1 });
    expect(countsFor("out_of_order", null)).toEqual({ reports: 1, problems: 1, waitNone: 0, waitShort: 0, waitLong: 0 });
  });

  it("says nothing until there are enough reports", () => {
    const few = [row(3, 12, { long: MIN_WAIT_REPORTS - 1 })];
    expect(usualTimes(few, TZ, WED_NOON)).toBeNull();
    expect(usualNow(null)).toBeNull();
  });

  it("averages weekdays together and needs a few reports per hour", () => {
    const rows = [
      row(1, 12, { long: 2 }),
      row(3, 12, { long: 1, short: 1 }),
      row(2, 13, { long: 2, short: 1 }),
      row(4, 9, { none: 3 }),
      row(5, 17, { short: 2 }), // only 2: no bar
      row(6, 12, { none: 1, short: 2 }),
    ];
    const u = usualTimes(rows, TZ, WED_NOON)!;
    expect(u.waitReports).toBe(15);
    expect(u.now).toEqual({ group: "weekday", hour: 12 });
    const wk = u.groups.weekday;
    expect(wk[12]).toMatchObject({ level: "long", score: 1.75 });
    expect(wk[13].level).toBe("long");
    expect(wk[9].level).toBe("none");
    expect(wk[17].level).toBeNull();
    expect(u.groups.weekend[12].level).toBe("short");
    expect(usualNow(u)?.level).toBe("long");
    expect(busiestWindow(wk)).toEqual({ from: 12, to: 14, level: "long" });
  });

  it("flags hours that are often not usable", () => {
    const rows = [row(2, 8, { none: 1, problems: 3 }), row(3, 12, { none: 8 })];
    const u = usualTimes(rows, TZ, WED_NOON)!;
    expect(u.groups.weekday[8]).toMatchObject({ oftenUnusable: true, level: null });
    expect(busiestWindow(u.groups.weekday)).toBeNull();
  });

  it("labels hours and ranges", () => {
    expect([0, 9, 12, 15].map(hourLabel)).toEqual(["midnight", "9 am", "12 pm", "3 pm"]);
    expect(hourRange(12, 14)).toBe("12–2 pm");
    expect(hourRange(7, 9)).toBe("7–9 am");
    expect(hourRange(11, 13)).toBe("11 am–1 pm");
    expect(hourRange(22, 24)).toBe("10 pm–midnight");
  });
});
