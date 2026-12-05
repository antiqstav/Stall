import type { TrustPolicy } from "./policy";

/**
 * Lifecycle of a community-reported access code.
 *
 *   reported   – submitted, nobody else has confirmed it yet          (shown)
 *   confirmed  – at least one other person said it worked recently    (shown)
 *   stale      – nobody has said it worked for `codeStaleDays`         (shown with warning)
 *   disputed   – `codeDisputeThreshold` people say it failed since the
 *                last success                                          (hidden)
 *   under_review – hidden after a sensitive-information report         (hidden)
 *   superseded – replaced by a newer submission                        (hidden, kept for audit)
 *   withdrawn  – removed by a moderator                                (hidden, kept for audit)
 */
export type CodeStatus =
  | "reported"
  | "confirmed"
  | "stale"
  | "disputed"
  | "under_review"
  | "superseded"
  | "withdrawn";

export const VISIBLE_CODE_STATUSES: CodeStatus[] = ["reported", "confirmed", "stale"];

export type CodeVersionInput = {
  state: "current" | "superseded" | "withdrawn";
  hiddenPendingReview: boolean;
  submittedAt: string;
  submittedBy: string | null;
};

export type VerificationInput = {
  userId: string;
  outcome: "worked" | "failed";
  at: string;
};

export type CodeAssessment = {
  status: CodeStatus;
  visible: boolean;
  /** Most recent moment anyone (including the submitter) said the code worked. */
  lastWorkedAt: string;
  /** Most recent confirmation by someone other than the submitter, if any. */
  lastConfirmedAt: string | null;
  /** Unique people other than the submitter whose latest report is "worked". */
  confirmations: number;
  /** Unique people reporting failure since the code last worked. */
  failuresSinceLastWorked: number;
  lastFailedAt: string | null;
};

const DAY_MS = 86_400_000;

export function assessCode(
  version: CodeVersionInput,
  verifications: VerificationInput[],
  policy: Pick<TrustPolicy, "codeStaleDays" | "codeDisputeThreshold">,
  now: Date = new Date(),
): CodeAssessment {
  // One row per person is enforced by the database; dedupe defensively anyway.
  const latestByUser = new Map<string, VerificationInput>();
  for (const v of verifications) {
    const prev = latestByUser.get(v.userId);
    if (!prev || prev.at < v.at) latestByUser.set(v.userId, v);
  }
  const unique = [...latestByUser.values()];

  let lastWorkedAt = version.submittedAt;
  let lastConfirmedAt: string | null = null;
  let confirmations = 0;
  for (const v of unique) {
    if (v.outcome !== "worked") continue;
    if (v.at > lastWorkedAt) lastWorkedAt = v.at;
    if (v.userId !== version.submittedBy) {
      confirmations++;
      if (!lastConfirmedAt || v.at > lastConfirmedAt) lastConfirmedAt = v.at;
    }
  }
  const failures = unique.filter((v) => v.outcome === "failed" && v.at > lastWorkedAt);
  const lastFailedAt = unique
    .filter((v) => v.outcome === "failed")
    .reduce<string | null>((acc, v) => (!acc || v.at > acc ? v.at : acc), null);

  const base = {
    lastWorkedAt,
    lastConfirmedAt,
    confirmations,
    failuresSinceLastWorked: failures.length,
    lastFailedAt,
  };

  let status: CodeStatus;
  if (version.state === "withdrawn") status = "withdrawn";
  else if (version.state === "superseded") status = "superseded";
  else if (version.hiddenPendingReview) status = "under_review";
  else if (failures.length >= policy.codeDisputeThreshold) status = "disputed";
  else if (now.getTime() - Date.parse(lastWorkedAt) > policy.codeStaleDays * DAY_MS) status = "stale";
  else status = confirmations > 0 ? "confirmed" : "reported";

  return { ...base, status, visible: VISIBLE_CODE_STATUSES.includes(status) };
}

/** True if the code is visible and worked within the "recently confirmed" window. */
export function isRecentlyWorking(a: CodeAssessment, recentDays: number, now: Date = new Date()): boolean {
  return (
    (a.status === "reported" || a.status === "confirmed") &&
    a.failuresSinceLastWorked === 0 &&
    now.getTime() - Date.parse(a.lastWorkedAt) <= recentDays * DAY_MS
  );
}

/**
 * Codes are strings. Keep every character the person typed except leading and
 * trailing whitespace and control characters. Internal spaces are preserved.
 */
export function normalizeCodeInput(raw: string): string {
   
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

/** Comparison key for "is this the same code?" (case-insensitive, ignores spaces). */
export function codeComparisonKey(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}
