"use client";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "./cx";

export const inputClass =
  "w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3.5 py-2.5 text-[16px] text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none focus-visible:outline-3 focus-visible:outline-[var(--focus)] aria-[invalid=true]:border-danger";

type FieldShell = { label: ReactNode; hint?: ReactNode; error?: string; optional?: boolean; className?: string };

function Shell({ id, label, hint, error, optional, className, children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[15px] font-semibold text-ink mb-1.5">
        {label}
        {optional && <span className="font-normal text-ink-3"> (optional)</span>}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13.5px] text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="mt-1.5 text-[13.5px] font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, optional, className, ...input }: FieldShell & ComponentProps<"input">) {
  const id = useId();
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <input
        id={id}
        className={inputClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        {...input}
      />
    </Shell>
  );
}

export function TextArea({ label, hint, error, optional, className, maxLength, value, ...input }: FieldShell & ComponentProps<"textarea">) {
  const id = useId();
  const len = typeof value === "string" ? value.length : 0;
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <textarea
        id={id}
        className={cx(inputClass, "min-h-24 resize-y")}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        maxLength={maxLength}
        value={value}
        {...input}
      />
      {maxLength && (
        <p className={cx("mt-1 text-right text-xs tabular", len > maxLength * 0.9 ? "text-warn" : "text-ink-3")} aria-live="polite">
          {len}/{maxLength}
        </p>
      )}
    </Shell>
  );
}

export function SelectField({ label, hint, error, optional, className, children, ...select }: FieldShell & ComponentProps<"select">) {
  const id = useId();
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <select id={id} className={cx(inputClass, "appearance-auto")} aria-invalid={error ? true : undefined} {...select}>
        {children}
      </select>
    </Shell>
  );
}

/** Large radio cards. Native radios keep keyboard (arrow keys) and screen-reader behavior. */
export function ChoiceGroup<T extends string>({
  legend,
  hint,
  value,
  onChange,
  options,
  error,
  columns = 1,
  optional,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; label: string; description?: string; icon?: ReactNode }[];
  error?: string;
  columns?: 1 | 2 | 3;
  optional?: boolean;
}) {
  const name = useId();
  return (
    <fieldset aria-describedby={error ? `${name}-err` : undefined}>
      <legend className="text-[15px] font-semibold text-ink mb-1">
        {legend}
        {optional && <span className="font-normal text-ink-3"> (optional)</span>}
      </legend>
      {hint && <p className="text-[13.5px] text-ink-3 mb-2">{hint}</p>}
      <div className={cx("grid gap-2 mt-2", columns === 2 && "sm:grid-cols-2", columns === 3 && "grid-cols-3")}>
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              "flex items-start gap-3 rounded-[var(--radius-md)] border px-3.5 py-3 cursor-pointer transition-colors min-h-12",
              value === o.value ? "border-accent bg-accent-soft" : "border-line-strong bg-surface hover:bg-surface-2",
              "has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--focus)]",
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1 accent-[var(--accent)] size-4 shrink-0" />
            {o.icon && <span className="mt-0.5 text-ink-2">{o.icon}</span>}
            <span className="min-w-0">
              <span className="block font-semibold text-[15px] text-ink">{o.label}</span>
              {o.description && <span className="block text-[13.5px] text-ink-2 mt-0.5">{o.description}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${name}-err`} className="mt-1.5 text-[13.5px] font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Compact yes / no / unknown control for a single attribute. */
export function TriToggle({ label, value, onChange }: { label: string; value: "yes" | "no" | "unknown"; onChange: (v: "yes" | "no" | "unknown") => void }) {
  const name = useId();
  const opts = [
    { v: "yes" as const, t: "Yes" },
    { v: "no" as const, t: "No" },
    { v: "unknown" as const, t: "Not sure" },
  ];
  return (
    <fieldset className="flex items-center justify-between gap-3 py-2 border-b border-line last:border-0">
      <legend className="sr-only">{label}</legend>
      <span className="text-[15px] text-ink" aria-hidden>
        {label}
      </span>
      <div className="inline-flex rounded-[var(--radius-sm)] border border-line-strong overflow-hidden shrink-0">
        {opts.map((o) => (
          <label
            key={o.v}
            className={cx(
              "px-3 py-1.5 text-sm font-semibold cursor-pointer min-w-[56px] text-center border-l border-line-strong first:border-l-0",
              value === o.v ? (o.v === "unknown" ? "bg-surface-3 text-ink" : "bg-accent text-white") : "bg-surface text-ink-2 hover:bg-surface-2",
              "has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:-outline-offset-3 has-[:focus-visible]:outline-[var(--focus)]",
            )}
          >
            <input type="radio" className="sr-only" name={name} checked={value === o.v} onChange={() => onChange(o.v)} aria-label={`${label}: ${o.t}`} />
            {o.t}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Checkbox({ label, description, checked, onChange }: { label: ReactNode; description?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer py-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-[18px] accent-[var(--accent)] shrink-0" />
      <span>
        <span className="block text-[15px] text-ink">{label}</span>
        {description && <span className="block text-[13.5px] text-ink-3 mt-0.5">{description}</span>}
      </span>
    </label>
  );
}
