"use client";
import { useEffect, useState } from "react";
import { NO_COUNT_KEY, needCountingOff } from "./needPing";

/** Lets a person stop this browser's map views from counting toward need zones. */
export function NeedCountToggle() {
  const [state, setState] = useState<"unknown" | "counting" | "off" | "signal">("unknown");

  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only settings, read after hydration
    setState(nav.globalPrivacyControl === true || nav.doNotTrack === "1" ? "signal" : needCountingOff() ? "off" : "counting");
  }, []);

  function set(off: boolean) {
    try {
      if (off) localStorage.setItem(NO_COUNT_KEY, "1");
      else localStorage.removeItem(NO_COUNT_KEY);
      setState(off ? "off" : "counting");
    } catch {
      /* ignore */
    }
  }

  if (state === "unknown") return null;
  if (state === "signal") return <p>Your browser sends a do-not-track signal, so this browser&apos;s views are never counted.</p>;
  return (
    <label className="flex items-start gap-2.5 my-3 cursor-pointer">
      <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={state === "off"} onChange={(e) => set(e.target.checked)} />
      <span>Don&apos;t count my map views on this browser</span>
    </label>
  );
}
