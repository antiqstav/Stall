/**
 * Configurable trust and freshness defaults. The server reads overrides from
 * environment variables (see src/server/config.ts); the defaults below are the
 * documented policy (docs/POLICIES.md).
 */
export type TrustPolicy = {
  /** Days since a code last worked after which it is shown as "may be outdated". */
  codeStaleDays: number;
  /** Unique people reporting failure since the last success that make a code "disputed" (hidden). */
  codeDisputeThreshold: number;
  /** "Recently confirmed" filter window, in days. */
  codeRecentDays: number;
  /** Minimum minutes between counted re-verifications by the same person. */
  verifyCooldownMinutes: number;
  /** Unique reporters needed before a review is hidden pending moderator review. */
  reviewReportHideThreshold: number;
  /** Days after which listing details are described as "not confirmed recently". */
  listingStaleDays: number;
  /** Radius in meters for duplicate detection. */
  duplicateRadiusM: number;
};

export const DEFAULT_POLICY: TrustPolicy = {
  codeStaleDays: 30,
  codeDisputeThreshold: 2,
  codeRecentDays: 7,
  verifyCooldownMinutes: 60,
  reviewReportHideThreshold: 3,
  listingStaleDays: 180,
  duplicateRadiusM: 80,
};
