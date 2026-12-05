"use client";
import { Star } from "lucide-react";
import { useId } from "react";
import { cx } from "./cx";

/** Read-only star display with a text equivalent for screen readers. */
export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cx("inline-flex items-center", className)} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }} aria-hidden>
            <Star className="absolute inset-0 text-line-strong" style={{ width: size, height: size }} strokeWidth={1.8} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="text-[#c98a00]" style={{ width: size, height: size }} fill="currentColor" strokeWidth={1.8} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

const WORDS = ["", "Poor", "Fair", "Okay", "Good", "Great"];

/**
 * Keyboard and screen-reader operable star input: a native radio group
 * (arrow keys move between stars).
 */
export function StarInput({
  label,
  value,
  onChange,
  required,
  error,
  size = 40,
  allowClear,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  required?: boolean;
  error?: string;
  size?: number;
  allowClear?: boolean;
}) {
  const name = useId();
  const errId = `${name}-err`;
  return (
    <fieldset aria-describedby={error ? errId : undefined}>
      <legend className="text-[15px] font-semibold text-ink mb-2">
        {label}
        {!required && <span className="font-normal text-ink-3"> (optional)</span>}
      </legend>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer rounded-md has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--focus)]">
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
              aria-label={`${n} star${n > 1 ? "s" : ""} — ${WORDS[n]}`}
              required={required && n === 1}
            />
            <Star
              aria-hidden
              style={{ width: size, height: size }}
              strokeWidth={1.6}
              className={cx("transition-colors p-0.5", value != null && n <= value ? "text-[#c98a00]" : "text-line-strong hover:text-[#e0b54a]")}
              fill={value != null && n <= value ? "currentColor" : "none"}
            />
          </label>
        ))}
        <span className="ml-2 text-sm text-ink-2 min-w-12" aria-hidden>
          {value ? WORDS[value] : ""}
        </span>
        {allowClear && value != null && (
          <button type="button" className="ml-auto text-sm text-ink-3 underline underline-offset-2 px-2 py-1" onClick={() => onChange(null)}>
            Clear
          </button>
        )}
      </div>
      {error && (
        <p id={errId} className="mt-1 text-sm text-danger font-medium">
          {error}
        </p>
      )}
    </fieldset>
  );
}
