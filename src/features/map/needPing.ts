"use client";
import type { LatLng } from "@/domain/geo";
import { dayIndex, PING_DWELL_MS, PING_MIN_ZOOM, STORE_ZOOM, tileOf } from "@/domain/needZones";

/** Set on the privacy page to stop counting this browser's map views. */
export const NO_COUNT_KEY = "stall:no-need-count";
const SENT_KEY = "stall:looked";

let timer: ReturnType<typeof setTimeout> | null = null;

export function needCountingOff(): boolean {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    return nav.globalPrivacyControl === true || nav.doNotTrack === "1" || localStorage.getItem(NO_COUNT_KEY) === "1";
  } catch {
    return true;
  }
}

/** Squares already counted today, so repeat views send nothing. Holds tile numbers only. */
function alreadySent(cell: string, day: number): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(SENT_KEY) ?? "null") as { day: number; cells: string[] } | null;
    const cells = v?.day === day ? v.cells : [];
    if (cells.includes(cell)) return true;
    localStorage.setItem(SENT_KEY, JSON.stringify({ day, cells: [...cells, cell].slice(-200) }));
    return false;
  } catch {
    return true;
  }
}

/**
 * Call on every map move. If the map then stays still at street level for a
 * few seconds while the page is visible, count one look at the view's center.
 */
export function scheduleNeedPing(center: LatLng, zoom: number) {
  cancelNeedPing();
  if (zoom < PING_MIN_ZOOM) return;
  timer = setTimeout(() => {
    timer = null;
    if (document.visibilityState !== "visible" || needCountingOff()) return;
    const { x, y } = tileOf(center, STORE_ZOOM);
    if (alreadySent(`${x},${y}`, dayIndex(new Date()))) return;
    void fetch("/api/needs/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: Math.round(center.lat * 1e5) / 1e5, lng: Math.round(center.lng * 1e5) / 1e5 }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => undefined);
  }, PING_DWELL_MS);
}

export function cancelNeedPing() {
  if (timer) clearTimeout(timer);
  timer = null;
}
