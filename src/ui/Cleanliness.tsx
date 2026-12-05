"use client";
import { useId } from "react";
import { cleanlinessWord, CLEANLINESS_MAX } from "@/domain/ranking";
import { cx } from "./cx";

/** Colour runs from clay (dirty) through sand to evergreen (spotless). */
export function cleanColor(score: number) {
  if (score >= 7) return "var(--accent)";
  if (score >= 5) return "var(--clean-mid)";
  return "var(--clean-low)";
}

/**
 * 0–10 cleanliness slider. Optional: it starts "not rated" and the value is
 * only set once the person drags, taps or uses the arrow keys.
 */
export function CleanlinessSlider({
  value,
  onChange,
  error,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  error?: string;
}) {
  const id = useId();
  const rated = value != null;
  const shown = value ?? 5;
  const pct = (shown / CLEANLINESS_MAX) * 100;
  const set = (raw: string) => onChange(Math.max(0, Math.min(CLEANLINESS_MAX, Math.round(Number(raw)))));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[15px] font-semibold text-ink">
          How clean was it? <span className="font-normal text-ink-3">(optional)</span>
        </label>
        {rated ? (
          <span className="text-[15px] tabular" aria-hidden>
            <strong className="text-ink">{value}</strong>
            <span className="text-ink-3">/10 · </span>
            <span className="font-semibold" style={{ color: cleanColor(value) }}>
              {cleanlinessWord(value)}
            </span>
          </span>
        ) : (
          <span className="text-[14px] text-ink-3">Not rated</span>
        )}
      </div>
      <div className="mt-3 px-1">
        <input
          id={id}
          type="range"
          min={0}
          max={CLEANLINESS_MAX}
          step={1}
          value={shown}
          aria-valuetext={rated ? `${value} out of 10, ${cleanlinessWord(value)}` : "Not rated"}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => set(e.target.value)}
          // A tap on the thumb's current spot doesn't fire "change"; count it as a rating.
          onPointerUp={(e) => set(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (!rated && (e.key === "Enter" || e.key === " ")) set(e.currentTarget.value);
          }}
          className={cx("stall-range w-full", !rated && "is-unrated")}
          style={{ ["--pct" as string]: rated ? `${pct}%` : "0%", ["--fill" as string]: rated ? cleanColor(shown) : "var(--line-strong)" }}
        />
        <div className="mt-1.5 flex justify-between text-[12.5px] text-ink-3" aria-hidden>
          <span>0 · Filthy</span>
          <span>5</span>
          <span>10 · Spotless</span>
        </div>
      </div>
      {rated && (
        <button type="button" className="mt-1 text-[13.5px] font-semibold text-ink-2 underline underline-offset-2 py-1" onClick={() => onChange(null)}>
          Clear cleanliness
        </button>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-[13.5px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Compact read-only display: "8.2 /10 Clean" with a thin meter. */
export function CleanMeter({ score, count, size = "sm", className }: { score: number; count?: number; size?: "sm" | "md"; className?: string }) {
  const label = `Cleanliness ${score.toFixed(1)} out of 10, ${cleanlinessWord(score)}${count != null ? `, from ${count} rating${count === 1 ? "" : "s"}` : ""}`;
  return (
    <span className={cx("inline-flex items-center gap-1.5", size === "md" ? "text-[14px]" : "text-[12.5px]", className)} role="img" aria-label={label}>
      <span className={cx("relative inline-block rounded-full bg-surface-3 overflow-hidden", size === "md" ? "h-1.5 w-16" : "h-1 w-10")} aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(score / CLEANLINESS_MAX) * 100}%`, background: cleanColor(score) }} />
      </span>
      <span className="tabular text-ink-2" aria-hidden>
        <strong className="text-ink font-semibold">{Number.isInteger(score) ? score : score.toFixed(1)}</strong>/10 clean
      </span>
    </span>
  );
}
