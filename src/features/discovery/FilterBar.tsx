"use client";
import { Check, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { ACCESSIBILITY_AMENITIES, AMENITY_LABELS, type Amenity } from "@/domain/constants";
import type { SortMode } from "@/domain/ranking";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Checkbox, ChoiceGroup } from "@/ui/Field";
import { cx } from "@/ui/cx";
import { activeFilterCount, EMPTY_FILTERS, type Filters } from "./filters";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[14px] font-semibold whitespace-nowrap border transition-colors shrink-0",
        on ? "bg-ink text-white border-ink" : "bg-surface text-ink border-line-strong hover:bg-surface-2",
      )}
    >
      {on && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}

export function FilterBar({
  filters,
  onChange,
  sort,
  onSort,
  className,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  sort: SortMode;
  onSort: (s: SortMode) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(filters);
  const toggle = (k: keyof Omit<Filters, "minRating" | "amenities">) => onChange({ ...filters, [k]: !filters[k] });
  const toggleAmenity = (a: Amenity) =>
    onChange({ ...filters, amenities: filters.amenities.includes(a) ? filters.amenities.filter((x) => x !== a) : [...filters.amenities, a] });

  return (
    <div className={className}>
      <div className="flex gap-2 overflow-x-auto no-scrollbar py-1 -mx-1 px-1 [scrollbar-width:none]" role="group" aria-label="Filters">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[14px] font-semibold border border-line-strong bg-surface hover:bg-surface-2 shrink-0"
          aria-label={`All filters and sorting${count ? `, ${count} active` : ""}`}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          Filters
          {count > 0 && <span className="ml-0.5 rounded-full bg-accent text-white text-[12px] px-1.5 tabular">{count}</span>}
        </button>
        <Chip on={filters.openNow} onClick={() => toggle("openNow")}>
          Open now
        </Chip>
        <Chip on={filters.noCode} onClick={() => toggle("noCode")}>
          No code
        </Chip>
        <Chip on={filters.publicAccess} onClick={() => toggle("publicAccess")}>
          Public
        </Chip>
        <Chip on={filters.noPurchase} onClick={() => toggle("noPurchase")}>
          No purchase
        </Chip>
        <Chip on={filters.recentCode} onClick={() => toggle("recentCode")}>
          Code confirmed recently
        </Chip>
        <Chip on={filters.minRating === 4} onClick={() => onChange({ ...filters, minRating: filters.minRating === 4 ? null : 4 })}>
          4★ & up
        </Chip>
        <Chip on={filters.amenities.includes("step_free_entry")} onClick={() => toggleAmenity("step_free_entry")}>
          Step-free
        </Chip>
        <Chip on={filters.amenities.includes("gender_neutral")} onClick={() => toggleAmenity("gender_neutral")}>
          Gender-neutral
        </Chip>
        <Chip on={filters.amenities.includes("changing_table")} onClick={() => toggleAmenity("changing_table")}>
          Changing table
        </Chip>
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Filters & sorting"
        footer={
          <>
            <Button variant="ghost" onClick={() => onChange(EMPTY_FILTERS)} disabled={!count}>
              Clear all
            </Button>
            <Button onClick={() => setOpen(false)}>Show results</Button>
          </>
        }
      >
        <div className="space-y-6">
          <ChoiceGroup
            legend="Sort by"
            value={sort}
            onChange={onSort}
            options={[
              {
                value: "best",
                label: "Closest & cleanest",
                description: "Balances distance and cleanliness: one point cleaner is worth about 2 extra minutes' walk. Unrated places count as average.",
              },
              { value: "distance", label: "Nearest", description: "Straight-line distance, not walking time." },
              {
                value: "rating",
                label: "Top rated",
                description: "Adjusted for the number of ratings, so one 5-star review doesn't outrank many good ones.",
              },
            ]}
          />
          <fieldset>
            <legend className="text-[15px] font-semibold mb-1">Access</legend>
            <Checkbox label="Open now" description="Only places with known hours that are open right now. Unknown hours are excluded." checked={filters.openNow} onChange={() => toggle("openNow")} />
            <Checkbox label="Public access" checked={filters.publicAccess} onChange={() => toggle("publicAccess")} />
            <Checkbox label="No purchase required" description="Reported as not requiring a purchase." checked={filters.noPurchase} onChange={() => toggle("noPurchase")} />
            <Checkbox label="No code required" checked={filters.noCode} onChange={() => toggle("noCode")} />
            <Checkbox label="Code confirmed recently" description="A community code reported or confirmed working in the last week." checked={filters.recentCode} onChange={() => toggle("recentCode")} />
          </fieldset>
          <ChoiceGroup
            legend="Minimum rating"
            value={filters.minRating == null ? "any" : String(filters.minRating)}
            onChange={(v) => onChange({ ...filters, minRating: v === "any" ? null : Number(v) })}
            columns={2}
            options={[
              { value: "any", label: "Any" },
              { value: "3", label: "3★ & up" },
              { value: "4", label: "4★ & up" },
              { value: "4.5", label: "4.5★ & up" },
            ]}
          />
          <fieldset>
            <legend className="text-[15px] font-semibold mb-1">Accessibility</legend>
            <p className="text-[13.5px] text-ink-3 mb-1">Community reports, not professional certification. Places where a feature is unknown are hidden when you filter for it.</p>
            {ACCESSIBILITY_AMENITIES.map((a) => (
              <Checkbox key={a} label={AMENITY_LABELS[a]} checked={filters.amenities.includes(a)} onChange={() => toggleAmenity(a)} />
            ))}
          </fieldset>
          <fieldset>
            <legend className="text-[15px] font-semibold mb-1">Facilities</legend>
            {(["gender_neutral", "single_user", "changing_table", "menstrual_products"] as Amenity[]).map((a) => (
              <Checkbox key={a} label={AMENITY_LABELS[a]} checked={filters.amenities.includes(a)} onChange={() => toggleAmenity(a)} />
            ))}
          </fieldset>
        </div>
      </Dialog>
    </div>
  );
}
