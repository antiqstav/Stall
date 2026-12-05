import { describe, expect, it } from "vitest";
import { assessCode, isRecentlyWorking, normalizeCodeInput } from "@/domain/codePolicy";
import { DEFAULT_POLICY } from "@/domain/policy";
import { openStatus, uniformWeek, validateHours, describeOpenStatus, type WeeklyHours } from "@/domain/hours";
import { accessCodeSchema, reviewSchema } from "@/domain/validation";
import { codeFreshnessLabel } from "@/domain/freshness";
import { bayesianRating } from "@/domain/ranking";
import { nameSimilarity, normalizeName, idFromRef, bathroomRef } from "@/domain/text";

const NOW = new Date("2026-06-15T18:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const v = (over: Partial<Parameters<typeof assessCode>[0]> = {}) => ({
  state: "current" as const,
  hiddenPendingReview: false,
  submittedAt: daysAgo(2),
  submittedBy: "alice",
  ...over,
});

describe("access code strings", () => {
  it("preserves leading zeros, symbols and letters exactly", () => {
    for (const code of ["0042#", "007", "*1234#", "A1b2", "12 34", "#*#"]) {
      expect(accessCodeSchema.parse(code)).toBe(code);
    }
  });
  it("trims only surrounding whitespace and control characters", () => {
    expect(normalizeCodeInput("  0042#\n")).toBe("0042#");
    expect(accessCodeSchema.parse(" 12 34 ")).toBe("12 34");
  });
  it("rejects empty and overlong codes", () => {
    expect(accessCodeSchema.safeParse("   ").success).toBe(false);
    expect(accessCodeSchema.safeParse("x".repeat(33)).success).toBe(false);
  });
});

describe("code trust policy", () => {
  it("is 'reported' until someone other than the submitter confirms", () => {
    const a = assessCode(v(), [{ userId: "alice", outcome: "worked", at: daysAgo(1) }], DEFAULT_POLICY, NOW);
    expect(a.status).toBe("reported");
    expect(a.confirmations).toBe(0);
  });
  it("counts unique people, so repeated confirmations cannot inflate trust", () => {
    const verifs = Array.from({ length: 10 }, (_, i) => ({ userId: "bob", outcome: "worked" as const, at: daysAgo(1 - i * 0.01) }));
    const a = assessCode(v(), verifs, DEFAULT_POLICY, NOW);
    expect(a.status).toBe("confirmed");
    expect(a.confirmations).toBe(1);
  });
  it("one failure is a warning, two unique failures since last success dispute and hide it", () => {
    const one = assessCode(v(), [{ userId: "bob", outcome: "failed", at: daysAgo(1) }], DEFAULT_POLICY, NOW);
    expect(one.visible).toBe(true);
    expect(one.failuresSinceLastWorked).toBe(1);
    const two = assessCode(
      v(),
      [
        { userId: "bob", outcome: "failed", at: daysAgo(1) },
        { userId: "cy", outcome: "failed", at: daysAgo(0.5) },
      ],
      DEFAULT_POLICY,
      NOW,
    );
    expect(two.status).toBe("disputed");
    expect(two.visible).toBe(false);
  });
  it("a later success clears earlier failures", () => {
    const a = assessCode(
      v(),
      [
        { userId: "bob", outcome: "failed", at: daysAgo(1.5) },
        { userId: "cy", outcome: "failed", at: daysAgo(1.2) },
        { userId: "dee", outcome: "worked", at: daysAgo(0.2) },
      ],
      DEFAULT_POLICY,
      NOW,
    );
    expect(a.status).toBe("confirmed");
    expect(a.failuresSinceLastWorked).toBe(0);
  });
  it("goes stale after the configured window and is never shown as fresh", () => {
    const a = assessCode(v({ submittedAt: daysAgo(45) }), [{ userId: "bob", outcome: "worked", at: daysAgo(31) }], DEFAULT_POLICY, NOW);
    expect(a.status).toBe("stale");
    expect(a.visible).toBe(true);
    expect(isRecentlyWorking(a, 7, NOW)).toBe(false);
    expect(codeFreshnessLabel(a, NOW).text).toMatch(/May be out of date/);
  });
  it("superseded, withdrawn and under-review codes are hidden", () => {
    for (const over of [{ state: "superseded" as const }, { state: "withdrawn" as const }, { hiddenPendingReview: true }]) {
      expect(assessCode(v(over), [], DEFAULT_POLICY, NOW).visible).toBe(false);
    }
  });
  it("produces plain-language freshness labels", () => {
    const a = assessCode(v({ submittedAt: daysAgo(5) }), [{ userId: "bob", outcome: "worked", at: daysAgo(2) }], DEFAULT_POLICY, NOW);
    expect(codeFreshnessLabel(a, NOW).text).toBe("Last confirmed 2 days ago.");
  });
});

describe("opening hours", () => {
  const TZ = "America/Los_Angeles";
  it("returns unknown without hours — never open or closed", () => {
    expect(openStatus(null, TZ, NOW).state).toBe("unknown");
  });
  it("evaluates in the venue's timezone, not the server's", () => {
    const h = uniformWeek("09:00", "17:00");
    // 18:00Z = 11:00 in Los Angeles (PDT) → open; but 18:00 in UTC would be closed.
    expect(openStatus(h, TZ, NOW).state).toBe("open");
    expect(openStatus(h, "UTC", NOW).state).toBe("closed");
  });
  it("handles overnight intervals across midnight", () => {
    const h = uniformWeek("16:00", "02:00");
    const at1am = new Date("2026-06-16T08:30:00Z"); // 01:30 PDT
    const s = openStatus(h, TZ, at1am);
    expect(s.state).toBe("open");
    expect(s.state === "open" && s.closesAt).toBe("02:00");
    expect(openStatus(h, TZ, new Date("2026-06-16T10:00:00Z")).state).toBe("closed"); // 03:00
  });
  it("handles overnight from Saturday into a closed Sunday", () => {
    const h: WeeklyHours = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [["20:00", "03:00"]], sun: [] };
    // Sunday 2026-06-14 01:00 PDT = 08:00Z
    expect(openStatus(h, TZ, new Date("2026-06-14T08:00:00Z")).state).toBe("open");
  });
  it("stays correct across a DST transition", () => {
    const h = uniformWeek("08:00", "09:00");
    // 2026-03-08 is the US spring-forward day. 08:30 PDT = 15:30Z; 08:30 PST the day before = 16:30Z.
    expect(openStatus(h, TZ, new Date("2026-03-08T15:30:00Z")).state).toBe("open");
    expect(openStatus(h, TZ, new Date("2026-03-07T16:30:00Z")).state).toBe("open");
    expect(openStatus(h, TZ, new Date("2026-03-08T16:30:00Z")).state).toBe("closed");
  });
  it("describes 24-hour places and validates formats", () => {
    expect(describeOpenStatus(openStatus(uniformWeek("00:00", "24:00"), TZ, NOW))).toBe("Open 24 hours");
    expect(validateHours({ ...uniformWeek("09:00", "17:00"), mon: [["25:00", "17:00"]] })).toBe(false);
  });
});

describe("reviews and ranking", () => {
  it("rejects future visit dates", () => {
    const s = reviewSchema("2026-06-15");
    expect(s.safeParse({ overall: 4, visitDate: "2026-06-16" }).success).toBe(false);
    expect(s.safeParse({ overall: 4, visitDate: "2026-06-15" }).success).toBe(true);
  });
  it("does not let one 5-star review outrank many solid ones", () => {
    expect(bayesianRating(5, 1)).toBeLessThan(bayesianRating(4.6 * 40, 40));
  });
});

describe("names and refs", () => {
  it("normalizes for duplicate matching", () => {
    expect(normalizeName("The Quill & Kettle Café")).toBe("quill kettle");
    expect(nameSimilarity("Quill and Kettle", "The Quill & Kettle Cafe")).toBe(1);
  });
  it("round-trips ids through readable refs", () => {
    const ref = bathroomRef("abc123xyz000", "Quill & Kettle", "Level 2");
    expect(ref).toBe("abc123xyz000-quill-and-kettle-level-2");
    expect(idFromRef(ref)).toBe("abc123xyz000");
  });
});
