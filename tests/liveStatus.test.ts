import { describe, expect, it } from "vitest";
import { isOutOfService, liveRankPenalty, liveStatus, minutesAgo, type Checkin } from "@/domain/liveStatus";

const NOW = new Date("2026-12-05T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const c = (userId: string, state: Checkin["state"], minAgo: number, extra: Partial<Checkin> = {}): Checkin => ({
  userId,
  state,
  wait: null,
  at: ago(minAgo),
  verified: false,
  ...extra,
});

describe("live status from check-ins", () => {
  it("is unknown with no recent check-ins", () => {
    expect(liveStatus([], NOW)).toBeNull();
  });

  it("reports a single problem, and it expires after its time to live", () => {
    const s = liveStatus([c("a", "out_of_order", 20)], NOW)!;
    expect(s.state).toBe("out_of_order");
    expect(s.usable).toBe(false);
    expect(s.reporters).toBe(1);
    expect(isOutOfService(s)).toBe(true);
    // Cleaning is short-lived: gone after 45 minutes.
    expect(liveStatus([c("a", "cleaning", 50)], NOW)).toBeNull();
    expect(liveStatus([c("a", "out_of_order", 7 * 60)], NOW)).toBeNull();
  });

  it("lets a newer report outweigh an older one", () => {
    const s = liveStatus([c("a", "out_of_order", 120), c("b", "working", 5)], NOW)!;
    expect(s.usable).toBe(true);
    expect(s.disagreeing).toBe(1);
    expect(s.disputed).toBe(false);
  });

  it("counts each person once, using their newest report", () => {
    const s = liveStatus([c("a", "out_of_order", 30), c("a", "working", 2), c("a", "working", 10)], NOW)!;
    expect(s.usable).toBe(true);
    expect(s.reporters).toBe(1);
    expect(s.disagreeing).toBe(0);
  });

  it("flags mixed reports instead of picking a side", () => {
    const s = liveStatus([c("a", "out_of_order", 5), c("b", "working", 6)], NOW)!;
    expect(s.disputed).toBe(true);
    expect(isOutOfService(s)).toBe(false);
    expect(liveRankPenalty(s)).toBeLessThan(liveRankPenalty(liveStatus([c("a", "closed", 5)], NOW)));
  });

  it("gives verified accounts more weight", () => {
    // Same age: the verified "working" wins over the unverified problem report.
    const s = liveStatus([c("a", "out_of_order", 10), c("b", "working", 10, { verified: true })], NOW)!;
    expect(s.usable).toBe(true);
  });

  it("names the weightiest problem and reports the newest line length when usable", () => {
    const problem = liveStatus([c("a", "cleaning", 5), c("b", "out_of_order", 5), c("c", "out_of_order", 8)], NOW)!;
    expect(problem.state).toBe("out_of_order");
    const ok = liveStatus([c("a", "working", 20, { wait: "long" }), c("b", "working", 3, { wait: "short" })], NOW)!;
    expect(ok.wait).toBe("short");
    expect(ok.reportedAt).toBe(ago(3));
  });

  it("formats how long ago", () => {
    expect(minutesAgo(ago(0), NOW)).toBe("just now");
    expect(minutesAgo(ago(12), NOW)).toBe("12 min ago");
    expect(minutesAgo(ago(130), NOW)).toBe("2 hr ago");
  });
});
