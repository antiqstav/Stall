import { Accessibility, Activity, AlertTriangle, Baby, DoorOpen, KeyRound, Lock, LockOpen, MessageCircleQuestion, Users, HelpCircle, Coins } from "lucide-react";
import type { ReactNode } from "react";
import { ACCESS_TYPE_LABELS, AMENITY_LABELS, type Amenity } from "@/domain/constants";
import { codeFreshnessLabel, relativeDays } from "@/domain/freshness";
import { currentDayIn, describeOpenStatus, openStatus } from "@/domain/hours";
import { CHECKIN_LABELS, minutesAgo, WAIT_LABELS, type LiveStatus } from "@/domain/liveStatus";
import type { BathroomSummary, PublicCode } from "@/domain/types";
import type { Tone } from "@/ui/Badge";

export function displayName(b: Pick<BathroomSummary, "name" | "label">) {
  return b.label ? `${b.name} · ${b.label}` : b.name;
}

export function openLabel(b: Pick<BathroomSummary, "hours" | "timezone" | "listingStatus">, now = new Date()): { text: string; tone: Tone } {
  if (b.listingStatus === "temporarily_unavailable") return { text: "Temporarily unavailable", tone: "danger" };
  if (b.listingStatus === "permanently_closed") return { text: "Permanently closed", tone: "danger" };
  const s = openStatus(b.hours, b.timezone, now);
  const text = describeOpenStatus(s, currentDayIn(b.timezone, now));
  return { text, tone: s.state === "open" ? "good" : s.state === "closed" ? "warning" : "neutral" };
}

/** Live status badge, or null when nobody has checked in lately. */
export function liveLabel(live: LiveStatus | null, now = new Date()): { text: string; tone: Tone; icon: ReactNode; detail: string } | null {
  if (!live) return null;
  const ago = minutesAgo(live.reportedAt, now);
  const people = `${live.reporters} ${live.reporters === 1 ? "person" : "people"}`;
  if (live.disputed)
    return {
      text: `Mixed reports · ${ago}`,
      tone: "warning",
      icon: <AlertTriangle className="size-3.5" aria-hidden />,
      detail: `Recent check-ins disagree about whether it's usable. Latest ${ago}.`,
    };
  if (live.usable)
    return {
      text: `Working${live.wait ? ` · ${WAIT_LABELS[live.wait].toLowerCase()}` : ""} · ${ago}`,
      tone: "good",
      icon: <Activity className="size-3.5" aria-hidden />,
      detail: `Reported working by ${people}, latest ${ago}.`,
    };
  return {
    text: `${CHECKIN_LABELS[live.state]} · ${ago}`,
    tone: live.state === "cleaning" || live.state === "no_access" ? "warning" : "danger",
    icon: <AlertTriangle className="size-3.5" aria-hidden />,
    detail: `Reported by ${people}, latest ${ago}.`,
  };
}

export function accessLabel(b: Pick<BathroomSummary, "accessType" | "feeStatus">): { text: string; tone: Tone; icon: ReactNode } {
  const icon =
    b.accessType === "public" ? <Users className="size-3.5" aria-hidden /> : b.accessType === "unknown" ? <HelpCircle className="size-3.5" aria-hidden /> : <DoorOpen className="size-3.5" aria-hidden />;
  return { text: ACCESS_TYPE_LABELS[b.accessType], tone: b.accessType === "public" ? "good" : "neutral", icon };
}

export function feeLabel(b: Pick<BathroomSummary, "feeStatus">): { text: string; icon: ReactNode } | null {
  if (b.feeStatus === "paid") return { text: "Paid", icon: <Coins className="size-3.5" aria-hidden /> };
  return null;
}

export function codeLabel(b: Pick<BathroomSummary, "codeAvailability" | "code">, now = new Date()): { text: string; tone: Tone; icon: ReactNode } {
  switch (b.codeAvailability) {
    case "no_code":
      return { text: "No code", tone: "good", icon: <LockOpen className="size-3.5" aria-hidden /> };
    case "ask_staff":
      return { text: "Ask staff", tone: "neutral", icon: <MessageCircleQuestion className="size-3.5" aria-hidden /> };
    case "unknown":
      return { text: "Access unknown", tone: "neutral", icon: <HelpCircle className="size-3.5" aria-hidden /> };
    case "code_unknown":
      return {
        text: b.code?.status === "disputed" ? "Code disputed" : "Code needed · unknown",
        tone: "warning",
        icon: <Lock className="size-3.5" aria-hidden />,
      };
    case "code_available": {
      if (b.code?.status === "stale") return { text: "Code · may be outdated", tone: "warning", icon: <KeyRound className="size-3.5" aria-hidden /> };
      const when = b.code ? relativeDays(b.code.lastWorkedAt, now) : "";
      return {
        text: b.code?.status === "confirmed" ? `Code · confirmed ${when}` : `Code · reported ${when}`,
        tone: b.code?.recentlyWorking ? "good" : "neutral",
        icon: <KeyRound className="size-3.5" aria-hidden />,
      };
    }
  }
}

export const KEY_AMENITIES: Amenity[] = ["step_free_entry", "accessible_stall", "gender_neutral", "changing_table"];

export function amenityIcon(a: Amenity) {
  if (a === "changing_table") return <Baby className="size-3.5" aria-hidden />;
  if (a === "step_free_entry" || a === "accessible_stall" || a === "grab_bars" || a === "elevator_access") return <Accessibility className="size-3.5" aria-hidden />;
  return null;
}

/** Only community-reported "yes" attributes appear as positive chips on cards. */
export function knownAmenities(b: Pick<BathroomSummary, "amenities">, limit = 3) {
  return KEY_AMENITIES.filter((a) => b.amenities[a].value === "yes")
    .slice(0, limit)
    .map((a) => ({ key: a, text: AMENITY_LABELS[a], icon: amenityIcon(a) }));
}

export function codeStatusDescription(c: PublicCode, now = new Date()) {
  return codeFreshnessLabel(
    {
      status: c.status,
      visible: c.visible,
      lastWorkedAt: c.lastWorkedAt,
      lastConfirmedAt: c.lastConfirmedAt,
      confirmations: c.confirmations,
      failuresSinceLastWorked: c.failuresSinceLastWorked,
      lastFailedAt: c.lastFailedAt,
    },
    now,
  );
}

export function directionsUrl(lat: number, lng: number) {
  // Opens the person's map app/site for navigation. Stall never computes routes.
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
export function appleMapsUrl(lat: number, lng: number, name: string) {
  return `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&q=${encodeURIComponent(name)}`;
}
export function osmUrl(lat: number, lng: number) {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=19/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}
