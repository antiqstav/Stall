"use client";
import { Clock } from "lucide-react";
import { useState } from "react";
import {
  busiestWindow,
  DAY_GROUP_LABELS,
  DAY_GROUPS,
  hourLabel,
  hourRange,
  USUAL_LABELS,
  type DayGroup,
  type HourUsual,
  type UsualTimes,
} from "@/domain/usualTimes";
import { cx } from "@/ui/cx";

function hourText(h: HourUsual): string {
  if (h.oftenUnusable) return "often reported not usable";
  return h.level ? USUAL_LABELS[h.level].toLowerCase() : "not enough reports yet";
}

/** Headline for one group of days: its busiest stretch, or that there's usually no line. */
function summary(hours: HourUsual[], group: DayGroup): string {
  const w = busiestWindow(hours);
  const when = group === "weekday" ? "on weekdays" : "on weekends";
  if (w) return `${USUAL_LABELS[w.level]} around ${hourRange(w.from, w.to)} ${when}`;
  if (hours.some((h) => h.level)) return `Usually no line ${when}`;
  return `Not enough reports ${when} yet`;
}

/** Hours that have reports on either kind of day, so the chart skips the empty night. */
function shownRange(u: UsualTimes): [number, number] {
  const has = (h: number) => DAY_GROUPS.some((g) => u.groups[g][h].level || u.groups[g][h].oftenUnusable);
  let from = 0;
  let to = 23;
  while (from < 23 && !has(from)) from++;
  while (to > from && !has(to)) to--;
  // Keep at least 8 hours and include "now" so the marker always shows.
  from = Math.min(from, u.now.hour);
  to = Math.max(to, u.now.hour);
  while (to - from < 7) {
    if (from > 0) from--;
    if (to - from < 7 && to < 23) to++;
  }
  return [from, to];
}

export function UsualTimesCard({ u }: { u: UsualTimes }) {
  const [group, setGroup] = useState<DayGroup>(u.now.group);
  const isToday = group === u.now.group;
  const [picked, setPicked] = useState<number | null>(null);
  const hours = u.groups[group];
  const [from, to] = shownRange(u);
  const shown = hours.slice(from, to + 1);
  const focus = picked ?? (isToday ? u.now.hour : null);
  const unusable = hours.filter((h) => h.oftenUnusable);

  return (
    <section aria-labelledby="usual-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="usual-h" className="flex items-center gap-2 font-bold text-ink">
          <Clock className="size-5 text-ink-2" aria-hidden /> Usual lines
        </h2>
        <div className="inline-flex rounded-full border border-line-strong p-0.5" role="group" aria-label="Days">
          {DAY_GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g);
                setPicked(null);
              }}
              className={cx(
                "h-8 px-3 rounded-full text-[13.5px] font-semibold",
                group === g ? "bg-accent text-white" : "text-ink-2 hover:bg-surface-2",
              )}
            >
              {DAY_GROUP_LABELS[g]}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-[15px] font-semibold text-ink">{summary(hours, group)}</p>

      <div className="mt-3">
        <ol className="flex items-end gap-[2px] h-24" aria-label={`Usual line by hour, ${DAY_GROUP_LABELS[group].toLowerCase()}`}>
          {shown.map((h) => {
            const now = isToday && h.hour === u.now.hour;
            const pct = h.score == null ? 0 : 12 + (h.score / 2) * 88;
            return (
              <li key={h.hour} className="flex-1 h-full flex flex-col justify-end">
                <button
                  type="button"
                  className="group relative h-full w-full flex items-end focus-visible:outline-2 focus-visible:outline-accent rounded-t-[4px]"
                  aria-label={`${hourLabel(h.hour)}: ${hourText(h)}${now ? " (now)" : ""}`}
                  onMouseEnter={() => setPicked(h.hour)}
                  onMouseLeave={() => setPicked(null)}
                  onFocus={() => setPicked(h.hour)}
                  onBlur={() => setPicked(null)}
                  onClick={() => setPicked(h.hour)}
                >
                  {h.score == null ? (
                    <span className="block w-full h-[3px] rounded-full bg-line" />
                  ) : (
                    <span
                      className={cx(
                        "block w-full rounded-t-[4px] transition-colors",
                        now ? "bg-accent" : focus === h.hour ? "bg-accent/70" : "bg-accent/35 group-hover:bg-accent/60",
                        h.oftenUnusable && "bg-[repeating-linear-gradient(135deg,var(--danger)_0_3px,transparent_3px_6px)]",
                      )}
                      style={{ height: `${pct}%` }}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-1 flex gap-[2px] text-[11px] text-ink-3 tabular" aria-hidden>
          {shown.map((h) => (
            <span key={h.hour} className="flex-1 text-center whitespace-nowrap overflow-visible">
              {isToday && h.hour === u.now.hour ? <span className="font-bold text-accent-ink">Now</span> : h.hour % 3 === 0 ? hourLabel(h.hour).replace(" ", "") : ""}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-2 min-h-[1.5em] text-[14px] text-ink-2" aria-live="polite">
        {focus != null && (
          <>
            <span className="font-semibold text-ink">
              {isToday && focus === u.now.hour && picked == null ? "Now" : hourLabel(focus)}:
            </span>{" "}
            {hourText(hours[focus])}
          </>
        )}
      </p>
      {unusable.length > 0 && (
        <p className="mt-1 text-[13.5px] text-ink-2">
          Often reported not usable around {unusable.map((h) => hourLabel(h.hour)).join(", ")}.
        </p>
      )}
      <p className="mt-2 text-[12.5px] text-ink-3">
        From {u.waitReports} line reports in past check-ins. Stall keeps only the hour of the week and the answer, never who or what day.
        Times are local to the venue.
      </p>
    </section>
  );
}
