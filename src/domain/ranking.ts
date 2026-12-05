/**
 * "Top rated" ordering uses a Bayesian average so a single 5-star review does
 * not outrank many solid reviews: the score is pulled toward a neutral prior
 * (3.5 stars) with the weight of 3 reviews. Explained in the UI.
 */
export const RATING_PRIOR_MEAN = 3.5;
export const RATING_PRIOR_WEIGHT = 3;

export function bayesianRating(sum: number, count: number): number {
  return (RATING_PRIOR_MEAN * RATING_PRIOR_WEIGHT + sum) / (RATING_PRIOR_WEIGHT + count);
}

export function averageRating(sum: number, count: number): number | null {
  return count > 0 ? Math.round((sum / count) * 10) / 10 : null;
}

export function sampleSizeNote(count: number): string {
  if (count === 0) return "No ratings yet";
  if (count === 1) return "Based on 1 rating";
  if (count < 5) return `Based on ${count} ratings · small sample`;
  return `Based on ${count} ratings`;
}

/* ---------------- Cleanliness (0–10) ---------------- */

/** 0 = filthy, 10 = spotless. */
export const CLEANLINESS_MAX = 10;
/**
 * Cleanliness estimate used for ranking: the average pulled toward a neutral
 * prior (5.5 / 10) with the weight of 2 reviews, so an unrated bathroom sits
 * mid-pack and one glowing review can't jump the queue.
 */
export const CLEAN_PRIOR_MEAN = 5.5;
export const CLEAN_PRIOR_WEIGHT = 2;

export function cleanlinessEstimate(sum: number, count: number): number {
  return (CLEAN_PRIOR_MEAN * CLEAN_PRIOR_WEIGHT + sum) / (CLEAN_PRIOR_WEIGHT + count);
}

export function cleanlinessWord(score: number): string {
  if (score >= 9) return "Spotless";
  if (score >= 7) return "Clean";
  if (score >= 5) return "Okay";
  if (score >= 3) return "Grubby";
  return "Dirty";
}

/* ---------------- "Closest & cleanest" ---------------- */

export type SortMode = "best" | "distance" | "rating";
export const SORT_MODES: SortMode[] = ["best", "distance", "rating"];

/**
 * One point of cleanliness is worth about this many extra metres of walking
 * (~2 minutes at an average pace). A spot 2 points cleaner wins if it is less
 * than ~300 m further away.
 */
export const METERS_PER_CLEAN_POINT = 150;

/** Higher is better. Combines distance and the cleanliness estimate. */
export function bestNearbyScore(distanceMeters: number, cleanEstimate: number): number {
  return cleanEstimate - distanceMeters / METERS_PER_CLEAN_POINT;
}

export function parseSort(v: string | null | undefined): SortMode {
  return v === "distance" || v === "rating" || v === "best" ? v : "best";
}
