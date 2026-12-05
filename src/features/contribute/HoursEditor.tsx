"use client";
import { DAY_LABELS, DAYS, emptyWeek, toMinutes, uniformWeek, type WeeklyHours } from "@/domain/hours";
import { Checkbox } from "@/ui/Field";
import { cx } from "@/ui/cx";

const timeInput =
  "h-10 rounded-[var(--radius-sm)] border border-line-strong bg-surface px-2 text-[15px] tabular disabled:opacity-40 w-[7.2rem] focus:outline-none focus-visible:outline-3 focus-visible:outline-[var(--focus)]";

/** Weekly hours: one interval per day (overnight allowed), or unknown. */
export function HoursEditor({ value, onChange, label = "Hours" }: { value: WeeklyHours | null; onChange: (h: WeeklyHours | null) => void; label?: string }) {
  const known = value != null;
  const setDay = (d: (typeof DAYS)[number], iv: [string, string] | null) => {
    if (!value) return;
    onChange({ ...value, [d]: iv ? [iv] : [] });
  };
  return (
    <fieldset>
      <legend className="text-[15px] font-semibold text-ink">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {[
          { t: "I don't know", on: !known, f: () => onChange(null) },
          { t: "Set hours", on: known, f: () => onChange(value ?? uniformWeek("09:00", "17:00")) },
          { t: "Open 24 hours", on: false, f: () => onChange(uniformWeek("00:00", "24:00")) },
        ].map((o) => (
          <button
            key={o.t}
            type="button"
            aria-pressed={o.on}
            onClick={o.f}
            className={cx("h-9 px-3.5 rounded-full text-[14px] font-semibold border", o.on ? "bg-ink text-white border-ink" : "bg-surface border-line-strong text-ink hover:bg-surface-2")}
          >
            {o.t}
          </button>
        ))}
      </div>
      {known && value && (
        <div className="mt-3 space-y-1.5">
          {DAYS.map((d) => {
            const iv = value[d][0] ?? null;
            const closed = !iv;
            const overnight = iv && toMinutes(iv[1]) <= toMinutes(iv[0]) && iv[1] !== "24:00";
            const is24 = iv && iv[0] === "00:00" && iv[1] === "24:00";
            return (
              <div key={d} className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-[14.5px] text-ink">{DAY_LABELS[d]}</span>
                <input
                  type="time"
                  className={timeInput}
                  aria-label={`${DAY_LABELS[d]} opens`}
                  value={iv?.[0] ?? ""}
                  disabled={closed || !!is24}
                  onChange={(e) => e.target.value && setDay(d, [e.target.value, iv?.[1] ?? "17:00"])}
                />
                <span className="text-ink-3" aria-hidden>
                  –
                </span>
                <input
                  type="time"
                  className={timeInput}
                  aria-label={`${DAY_LABELS[d]} closes`}
                  value={is24 ? "" : (iv?.[1] ?? "")}
                  disabled={closed || !!is24}
                  onChange={(e) => e.target.value && e.target.value !== iv?.[0] && setDay(d, [iv?.[0] ?? "09:00", e.target.value === "00:00" ? "24:00" : e.target.value])}
                />
                <Checkbox label="Closed" checked={closed} onChange={(c) => setDay(d, c ? null : ["09:00", "17:00"])} />
                {is24 && <span className="text-[13px] text-ink-3">24 hours</span>}
                {overnight && <span className="text-[13px] text-ink-3">closes next day</span>}
              </div>
            );
          })}
          <button type="button" className="text-[14px] font-semibold text-accent hover:underline py-1" onClick={() => onChange({ ...emptyWeek(), ...Object.fromEntries(DAYS.map((d) => [d, value.mon])) } as WeeklyHours)}>
            Copy Monday to every day
          </button>
          <p className="text-[13px] text-ink-3">Use the venue&apos;s local time. A closing time earlier than opening means it closes after midnight.</p>
        </div>
      )}
    </fieldset>
  );
}
