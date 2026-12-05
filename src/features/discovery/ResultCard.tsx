"use client";
import Link from "next/link";
import { Layers, Star } from "lucide-react";
import { CATEGORY_LABELS } from "@/domain/constants";
import { indoorLine } from "@/domain/indoor";
import type { BathroomSummary } from "@/domain/types";
import { formatDistance } from "@/lib/format";
import { Badge, SampleBadge } from "@/ui/Badge";
import { CleanMeter } from "@/ui/Cleanliness";
import { cx } from "@/ui/cx";
import { accessLabel, codeLabel, feeLabel, knownAmenities, liveLabel, openLabel } from "../bathroom/labels";

export type DistanceInfo = { meters: number; from: "you" | "area"; areaName?: string } | null;

export function DistanceText({ d }: { d: DistanceInfo }) {
  if (!d) return null;
  return (
    <span className="tabular">
      {formatDistance(d.meters)} {d.from === "you" ? "away" : `from ${d.areaName ?? "search center"}`}
      <span className="sr-only"> (straight-line distance)</span>
    </span>
  );
}

export function ResultCard({
  b,
  distance,
  selected,
  href,
  onSelect,
  onHover,
  withinVenue,
}: {
  b: BathroomSummary;
  /** On the venue page: lead with the bathroom's label instead of repeating the venue name. */
  withinVenue?: boolean;
  distance: DistanceInfo;
  selected?: boolean;
  href: string;
  onSelect?: (e: React.MouseEvent) => void;
  onHover?: (id: string | null) => void;
}) {
  const open = openLabel(b);
  const live = liveLabel(b.live);
  const access = accessLabel(b);
  const code = codeLabel(b);
  const fee = feeLabel(b);
  const amenities = knownAmenities(b);
  // On the venue page the floor is already the group heading.
  const where = indoorLine(withinVenue ? null : b.floor, b.zone);
  return (
    <Link
      href={href}
      onClick={onSelect}
      onMouseEnter={() => onHover?.(b.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(b.id)}
      aria-current={selected ? "true" : undefined}
      className={cx(
        "focus-inset block rounded-[var(--radius-lg)] border bg-surface px-4 py-3.5 transition-[border-color,box-shadow]",
        selected ? "border-accent shadow-md ring-1 ring-accent" : "border-line hover:border-line-strong hover:shadow-sm",
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-[16.5px] leading-snug text-ink line-clamp-2 break-words">
            {withinVenue ? (
              (b.label ?? "Unlabeled bathroom")
            ) : (
              <>
                {b.name}
                {b.label && <span className="font-medium text-ink-2"> · {b.label}</span>}
              </>
            )}
          </h3>
          {where && (
            <p className="mt-0.5 flex items-center gap-1 text-[13.5px] font-semibold text-ink-2">
              <Layers className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">Inside: </span>
              {where}
            </p>
          )}
          <p className="mt-0.5 text-[13.5px] text-ink-3 flex flex-wrap gap-x-1.5">
            {!withinVenue && <span>{CATEGORY_LABELS[b.category]}</span>}
            {distance && (
              <>
                <span aria-hidden>·</span>
                <DistanceText d={distance} />
              </>
            )}
          </p>
        </div>
        <div className="text-right shrink-0">
          {b.rating.count > 0 ? (
            <p className="flex items-center gap-1 justify-end font-bold text-ink tabular">
              <Star className="size-4 text-[#c98a00]" fill="currentColor" aria-hidden />
              {b.rating.average!.toFixed(1)}
              <span className="font-normal text-ink-3 text-[13px]">({b.rating.count})</span>
              <span className="sr-only">
                {" "}
                average from {b.rating.count} rating{b.rating.count === 1 ? "" : "s"}
              </span>
            </p>
          ) : (
            <p className="text-[13px] text-ink-3">No ratings yet</p>
          )}
          {b.rating.cleanlinessAverage != null && (
            <div className="mt-1">
              <CleanMeter score={b.rating.cleanlinessAverage} count={b.rating.cleanlinessCount} />
            </div>
          )}
          {b.isSample && <div className="mt-1"><SampleBadge /></div>}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {live && (
          <Badge tone={live.tone} icon={live.icon}>
            {live.text}
          </Badge>
        )}
        <Badge tone={open.tone}>{open.text}</Badge>
        <Badge tone={access.tone} icon={access.icon}>
          {access.text}
        </Badge>
        {fee && <Badge tone="neutral" icon={fee.icon}>{fee.text}</Badge>}
        <Badge tone={code.tone} icon={code.icon}>
          {code.text}
        </Badge>
        {amenities.map((a) => (
          <Badge key={a.key} tone="outline" icon={a.icon}>
            {a.text}
          </Badge>
        ))}
      </div>
      {b.openClosureReports > 0 && (
        <p className="mt-2 text-[13px] font-medium text-warn">
          {b.openClosureReports} recent report{b.openClosureReports > 1 ? "s" : ""} say it may be closed (unreviewed)
        </p>
      )}
    </Link>
  );
}

export function ResultCardSkeleton() {
  return (
    <div className="rounded-[var(--radius-lg)] border border-line bg-surface px-4 py-3.5" aria-hidden>
      <div className="flex justify-between gap-3">
        <div className="flex-1">
          <div className="skeleton h-5 w-3/5" />
          <div className="skeleton h-3.5 w-2/5 mt-2" />
        </div>
        <div className="skeleton h-5 w-14" />
      </div>
      <div className="flex gap-1.5 mt-3">
        <div className="skeleton h-5 w-24 rounded-full" />
        <div className="skeleton h-5 w-16 rounded-full" />
        <div className="skeleton h-5 w-20 rounded-full" />
      </div>
    </div>
  );
}
