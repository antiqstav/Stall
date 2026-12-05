/**
 * Plain-language freshness labels. All functions take `now` so they are
 * deterministic in tests.
 */
import type { CodeAssessment } from "./codePolicy";

const DAY_MS = 86_400_000;

export function daysBetween(fromIso: string, now: Date = new Date()): number {
  return Math.floor((now.getTime() - Date.parse(fromIso)) / DAY_MS);
}

export function relativeDays(fromIso: string, now: Date = new Date()): string {
  const days = daysBetween(fromIso, now);
  if (days <= 0) {
    const sameDay = new Date(fromIso).toDateString() === now.toDateString();
    return sameDay ? "today" : "yesterday";
  }
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "1 week ago";
  if (days < 31) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "1 month ago";
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

export type FreshnessTone = "good" | "neutral" | "warning" | "danger";

export function codeFreshnessLabel(a: CodeAssessment, now: Date = new Date()): { text: string; tone: FreshnessTone } {
  switch (a.status) {
    case "confirmed": {
      const when = relativeDays(a.lastWorkedAt, now);
      return { text: when === "today" ? "Last confirmed today." : `Last confirmed ${when}.`, tone: a.failuresSinceLastWorked ? "warning" : "good" };
    }
    case "reported": {
      const when = relativeDays(a.lastWorkedAt, now);
      return { text: when === "today" ? "Shared today. Not confirmed yet." : `Shared ${when}. Not confirmed yet.`, tone: a.failuresSinceLastWorked ? "warning" : "neutral" };
    }
    case "stale":
      return { text: `May be out of date. Last worked ${relativeDays(a.lastWorkedAt, now)}.`, tone: "warning" };
    case "disputed":
      return { text: "Disputed · recent reports say it didn't work", tone: "danger" };
    case "under_review":
      return { text: "Hidden while a moderator reviews a report", tone: "danger" };
    case "superseded":
      return { text: "Replaced by a newer code", tone: "neutral" };
    case "withdrawn":
      return { text: "Removed by a moderator", tone: "danger" };
  }
}

export function listingFreshnessLabel(confirmedAt: string, staleDays: number, now: Date = new Date()): { text: string; stale: boolean } {
  const stale = daysBetween(confirmedAt, now) > staleDays;
  return { text: `Details last confirmed ${relativeDays(confirmedAt, now)}`, stale };
}
