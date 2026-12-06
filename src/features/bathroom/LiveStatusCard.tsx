"use client";
import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { CHECKIN_LABELS, CHECKIN_STATES, minutesAgo, WAIT_LABELS, WAITS, type CheckinState, type Wait } from "@/domain/liveStatus";
import type { BathroomDetail } from "@/domain/types";
import { USUAL_LABELS, usualNow } from "@/domain/usualTimes";
import { api, ApiError } from "@/lib/api";
import { Badge } from "@/ui/Badge";
import { useToast } from "@/ui/Toast";
import { cx } from "@/ui/cx";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { liveLabel } from "./labels";

/** Set when someone taps Directions, so we can ask "Was it usable?" when they come back. */
export const wentKey = (id: string) => `stall:went:${id}`;
const ASK_AFTER_MS = 2 * 60_000;
const ASK_UNTIL_MS = 3 * 60 * 60_000;

function cameBack(b: BathroomDetail): boolean {
  try {
    const went = Number(sessionStorage.getItem(wentKey(b.id)));
    if (!went) return false;
    const age = Date.now() - went;
    const answeredSince = b.viewer.myCheckin && new Date(b.viewer.myCheckin.at).getTime() > went;
    return age >= ASK_AFTER_MS && age <= ASK_UNTIL_MS && !answeredSince;
  } catch {
    return false;
  }
}

export function LiveStatusCard({ b, setData }: { b: BathroomDetail; setData: (d: BathroomDetail) => void }) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [returned, setReturned] = useState(false);
  const label = liveLabel(b.live);
  const mine = b.viewer.myCheckin;
  const usual = usualNow(b.usualTimes);
  // Right after "Working", offer the line length (it updates the same check-in).
  const [askWait, setAskWait] = useState(false);

  // Back from the Directions trip? Ask.
  useEffect(() => {
    const check = () => setReturned(cameBack(b));
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [b]);

  async function send(state: CheckinState, wait: Wait | null = null) {
    setBusy(wait ?? state);
    try {
      const res = await withAuth(
        () =>
          api<{ live: BathroomDetail["live"]; myCheckin: BathroomDetail["viewer"]["myCheckin"] }>(`/api/bathrooms/${b.id}/status`, {
            method: "POST",
            body: { state, wait },
          }),
        "Sign in to check in. It keeps live status trustworthy.",
      );
      setData({ ...b, live: res.live, viewer: { ...b.viewer, signedIn: true, myCheckin: res.myCheckin } });
      try {
        sessionStorage.removeItem(wentKey(b.id));
      } catch {
        /* ignore */
      }
      setReturned(false);
      setAskWait(state === "working" && !wait);
      toast(wait ? "Thanks — line length added." : state === "working" ? "Thanks! Was there a line?" : "Thanks — others will see this before they go.");
    } catch (err) {
      if (!(err instanceof AuthCancelled)) toast(err instanceof ApiError ? err.message : "Couldn't save your check-in.", "error");
    } finally {
      setBusy(null);
    }
  }

  const closed = b.listingStatus === "merged" || b.listingStatus === "permanently_closed" || b.listingStatus === "removed";

  return (
    <section
      id="live"
      aria-labelledby="live-h"
      className={cx("scroll-mt-20 rounded-[var(--radius-lg)] border bg-surface p-4", returned ? "border-accent ring-1 ring-accent" : "border-line")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="live-h" className="flex items-center gap-2 font-bold text-ink">
          <Activity className="size-5 text-ink-2" aria-hidden /> Live status
        </h2>
        {label && (
          <Badge tone={label.tone} icon={label.icon}>
            {label.text}
          </Badge>
        )}
      </div>
      <p className="mt-1 text-[14px] text-ink-2" aria-live="polite">
        {label ? label.detail : "No one has checked in over the last few hours."}
        {!label && usual && (
          <>
            {" "}
            <span className="font-semibold text-ink">
              {usual.oftenUnusable ? "It's often reported not usable at this hour." : `${USUAL_LABELS[usual.level!]} at this hour.`}
            </span>
          </>
        )}
      </p>

      {!closed && (
        <>
          <p className="mt-3 font-semibold text-ink">{returned ? `Back from ${b.name}? Was it usable?` : "Is it usable right now?"}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Check in">
            {CHECKIN_STATES.map((s) => {
              const chosen = mine?.state === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  disabled={!!busy}
                  aria-pressed={chosen}
                  className={cx(
                    "h-10 px-3.5 rounded-full border text-[14px] font-semibold transition-colors disabled:opacity-60",
                    chosen
                      ? s === "working"
                        ? "bg-accent text-white border-accent"
                        : "bg-danger text-white border-danger"
                      : s === "working"
                        ? "border-accent text-accent hover:bg-accent-soft"
                        : "border-line-strong text-ink hover:bg-surface-2",
                  )}
                >
                  {busy === s ? "Saving…" : CHECKIN_LABELS[s]}
                </button>
              );
            })}
          </div>

          {askWait && mine?.state === "working" && (
            <div className="mt-3">
              <p className="text-[14px] text-ink-2">Was there a line?</p>
              <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Line length">
                {WAITS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => send("working", w)}
                    disabled={!!busy}
                    aria-pressed={mine?.wait === w}
                    className={cx(
                      "h-9 px-3 rounded-full border text-[13.5px] font-semibold disabled:opacity-60",
                      mine?.wait === w ? "bg-accent-soft border-accent text-accent-ink" : "border-line-strong text-ink-2 hover:bg-surface-2",
                    )}
                  >
                    {busy === w ? "Saving…" : WAIT_LABELS[w]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mine && (
            <p className="mt-2.5 text-[13px] text-ink-3">
              You said {CHECKIN_LABELS[mine.state].toLowerCase()}
              {mine.wait ? ` (${WAIT_LABELS[mine.wait].toLowerCase()})` : ""} {minutesAgo(mine.at)}. Tap another answer to update it.
            </p>
          )}
        </>
      )}
      <p className="mt-3 text-[12.5px] text-ink-3">
        Based on visitors&apos; check-ins, newest first. Reports expire after a few hours and are deleted after a day. Others see how many people
        reported, never who.
      </p>
    </section>
  );
}
