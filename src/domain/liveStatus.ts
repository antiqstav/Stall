/**
 * Live status: is this bathroom usable right now? Worked out from recent
 * check-ins ("Was it usable?"), never claimed as fact. Pure functions, shared
 * by the server (ranking, filters) and the client (labels).
 */

export const CHECKIN_STATES = ["working", "out_of_order", "cleaning", "closed", "no_access"] as const;
export type CheckinState = (typeof CHECKIN_STATES)[number];

export const WAITS = ["none", "short", "long"] as const;
export type Wait = (typeof WAITS)[number];

/** How long one report counts, in minutes. Short-lived problems expire sooner. */
export const CHECKIN_TTL_MIN: Record<CheckinState, number> = {
  working: 120,
  out_of_order: 360,
  cleaning: 45,
  closed: 240,
  no_access: 120,
};
export const MAX_CHECKIN_TTL_MIN = Math.max(...Object.values(CHECKIN_TTL_MIN));
/** A report's weight halves every this many minutes, so newer reports win. */
export const CHECKIN_HALF_LIFE_MIN = 30;
/** Reports from people with a verified email count a bit more. */
export const VERIFIED_CHECKIN_WEIGHT = 1.5;
/** A second check-in by the same person within this window replaces the first. */
export const CHECKIN_EDIT_WINDOW_MIN = 10;
/** Check-ins are deleted after this long: they show where someone was, and when. */
export const CHECKIN_RETENTION_HOURS = 24;
/** The losing side counts as "mixed reports" once it has this share of the winning side's weight. */
const DISPUTE_RATIO = 0.5;

export type Checkin = { userId: string; state: CheckinState; wait: Wait | null; at: string; verified: boolean };

export type LiveStatus = {
  /** What the weightier recent reports say. */
  state: CheckinState;
  usable: boolean;
  /** Newest report that agrees with `state`'s side. */
  reportedAt: string;
  /** People whose latest report agrees (usable vs not usable). */
  reporters: number;
  /** People whose latest, still-current report says the opposite. */
  disagreeing: number;
  /** Recent reports disagree enough that neither side should be trusted. */
  disputed: boolean;
  /** Newest line report, only when usable. */
  wait: Wait | null;
};

const MIN = 60_000;

function ageMinutes(at: string, now: Date): number {
  return (now.getTime() - new Date(at).getTime()) / MIN;
}

/** Live status from check-ins, or null when nobody has reported recently. */
export function liveStatus(checkins: Checkin[], now: Date): LiveStatus | null {
  // One voice per person: their newest report.
  const latest = new Map<string, Checkin>();
  for (const c of checkins) {
    const prev = latest.get(c.userId);
    if (!prev || c.at > prev.at) latest.set(c.userId, c);
  }
  const active = [...latest.values()].filter((c) => {
    const age = ageMinutes(c.at, now);
    return age >= -1 && age < CHECKIN_TTL_MIN[c.state];
  });
  if (!active.length) return null;

  const weight = (c: Checkin) => 0.5 ** (Math.max(0, ageMinutes(c.at, now)) / CHECKIN_HALF_LIFE_MIN) * (c.verified ? VERIFIED_CHECKIN_WEIGHT : 1);
  const usable = active.filter((c) => c.state === "working");
  const problems = active.filter((c) => c.state !== "working");
  const sum = (xs: Checkin[]) => xs.reduce((s, c) => s + weight(c), 0);
  const usableWeight = sum(usable);
  const problemWeight = sum(problems);

  const usableWins = usableWeight >= problemWeight;
  const winners = usableWins ? usable : problems;
  const losers = usableWins ? problems : usable;
  const winWeight = Math.max(usableWeight, problemWeight);
  const loseWeight = Math.min(usableWeight, problemWeight);

  let state: CheckinState = "working";
  if (!usableWins) {
    // The specific problem with the most weight behind it.
    const byState = new Map<CheckinState, number>();
    for (const c of problems) byState.set(c.state, (byState.get(c.state) ?? 0) + weight(c));
    state = [...byState.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  const newest = winners.reduce((a, b) => (b.at > a.at ? b : a));
  const withWait = usableWins ? usable.filter((c) => c.wait).sort((a, b) => (a.at < b.at ? 1 : -1))[0] : undefined;

  return {
    state,
    usable: usableWins,
    reportedAt: newest.at,
    reporters: winners.length,
    disagreeing: losers.length,
    disputed: loseWeight > 0 && loseWeight >= winWeight * DISPUTE_RATIO,
    wait: withWait?.wait ?? null,
  };
}

/** A confident "not usable right now" (not mixed reports). */
export function isOutOfService(live: LiveStatus | null | undefined): boolean {
  return !!live && !live.usable && !live.disputed;
}

/**
 * Subtracted from the "Closest & cleanest" score. Out-of-service places drop
 * below everything nearby that might work; mixed reports cost a little.
 */
export function liveRankPenalty(live: LiveStatus | null | undefined): number {
  if (!live) return 0;
  if (isOutOfService(live)) return 100;
  if (live.disputed) return 1;
  return 0;
}

export const CHECKIN_LABELS: Record<CheckinState, string> = {
  working: "Working",
  out_of_order: "Out of order",
  cleaning: "Closed for cleaning",
  closed: "Closed early",
  no_access: "Couldn't get in",
};

export const WAIT_LABELS: Record<Wait, string> = { none: "No line", short: "Short line", long: "Long line" };

/** "just now", "5 min ago", "2 hr ago". */
export function minutesAgo(at: string, now: Date = new Date()): string {
  const m = Math.max(0, Math.floor(ageMinutes(at, now)));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} hr ago`;
}
