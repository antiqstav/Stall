"use client";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { EMPTY_INDOOR, INDOOR_LIMITS, type IndoorDirections } from "@/domain/indoor";
import { Button, IconButton } from "@/ui/Button";
import { inputClass, TextField } from "@/ui/Field";

/** Form state: strings stay as typed (empty, not null) until submit. */
export type IndoorDraft = { floor: string; zone: string; entrance: string; steps: string[] };

export const EMPTY_INDOOR_DRAFT: IndoorDraft = { floor: "", zone: "", entrance: "", steps: [] };

export function indoorDraftFrom(d: IndoorDirections | null | undefined): IndoorDraft {
  const v = d ?? EMPTY_INDOOR;
  return { floor: v.floor ?? "", zone: v.zone ?? "", entrance: v.entrance ?? "", steps: [...v.steps] };
}

/** What the API takes. Blank fields become null; blank steps are dropped. */
export function indoorPayload(d: IndoorDraft): IndoorDirections {
  const t = (s: string) => s.replace(/\s+/g, " ").trim() || null;
  return { floor: t(d.floor), zone: t(d.zone), entrance: t(d.entrance), steps: d.steps.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean) };
}

export function IndoorFields({ value, onChange }: { value: IndoorDraft; onChange: (v: IndoorDraft) => void }) {
  const set = (p: Partial<IndoorDraft>) => onChange({ ...value, ...p });
  const steps = value.steps;
  const setStep = (i: number, s: string) => set({ steps: steps.map((x, j) => (j === i ? s : x)) });
  const move = (i: number, by: -1 | 1) => {
    const next = [...steps];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set({ steps: next });
  };

  return (
    <fieldset className="space-y-4">
      <legend className="text-[15px] font-semibold text-ink">
        Where is it inside? <span className="font-normal text-ink-3">(optional)</span>
      </legend>
      <p className="-mt-2 text-[13.5px] text-ink-3">Helps in malls, stations, airports and big buildings.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <TextField label="Floor" value={value.floor} onChange={(e) => set({ floor: e.target.value })} maxLength={INDOOR_LIMITS.floorMax} placeholder="e.g. Level 2, Ground, B1" autoComplete="off" />
        <TextField label="Wing or area" value={value.zone} onChange={(e) => set({ zone: e.target.value })} maxLength={INDOOR_LIMITS.zoneMax} placeholder="e.g. East wing, Food court" autoComplete="off" />
      </div>
      <TextField label="Best entrance" value={value.entrance} onChange={(e) => set({ entrance: e.target.value })} maxLength={INDOOR_LIMITS.entranceMax} placeholder="e.g. Main doors on 5th Ave" autoComplete="off" />

      <div>
        <p className="text-[15px] font-semibold text-ink mb-1.5" id="steps-label">
          Steps from the entrance
        </p>
        {steps.length > 0 && (
          <ol className="space-y-2" aria-labelledby="steps-label">
            {steps.map((s, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="w-6 shrink-0 text-center font-bold text-ink-2 tabular" aria-hidden>
                  {i + 1}
                </span>
                <input
                  className={inputClass}
                  value={s}
                  onChange={(e) => setStep(i, e.target.value)}
                  maxLength={INDOOR_LIMITS.stepMax}
                  aria-label={`Step ${i + 1}`}
                  placeholder={i === 0 ? "e.g. Take the escalator to Level 2" : "Next step"}
                  autoComplete="off"
                />
                <IconButton label={`Move step ${i + 1} up`} size="sm" onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp className="size-4" />
                </IconButton>
                <IconButton label={`Move step ${i + 1} down`} size="sm" onClick={() => move(i, 1)} disabled={i === steps.length - 1}>
                  <ArrowDown className="size-4" />
                </IconButton>
                <IconButton label={`Remove step ${i + 1}`} size="sm" onClick={() => set({ steps: steps.filter((_, j) => j !== i) })}>
                  <X className="size-4" />
                </IconButton>
              </li>
            ))}
          </ol>
        )}
        {steps.length < INDOOR_LIMITS.stepsMax && (
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => set({ steps: [...steps, ""] })} icon={<Plus className="size-4" aria-hidden />}>
            {steps.length ? "Add a step" : "Add steps"}
          </Button>
        )}
        <p className="mt-1.5 text-[13.5px] text-ink-3">Short and in order, like “Past the food court, turn left”. Up to {INDOOR_LIMITS.stepsMax}.</p>
      </div>
    </fieldset>
  );
}
