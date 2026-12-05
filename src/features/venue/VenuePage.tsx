"use client";
import { Layers, Navigation, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CATEGORY_LABELS } from "@/domain/constants";
import { groupByFloor } from "@/domain/indoor";
import type { VenueDetail } from "@/domain/types";
import { api, ApiError } from "@/lib/api";
import { SampleBadge } from "@/ui/Badge";
import { LinkButton } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { directionsUrl } from "../bathroom/labels";
import { ResultCard, ResultCardSkeleton } from "../discovery/ResultCard";
import { AppHeader } from "../shell/AppHeader";

export function VenuePage({ venueRef }: { venueRef: string }) {
  const [v, setV] = useState<VenueDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    api<VenueDetail>(`/api/venues/${encodeURIComponent(venueRef)}`, { signal: ctrl.signal })
      .then(setV)
      .catch((err) => {
        if ((err as Error).name !== "AbortError") setError(err instanceof ApiError ? err.message : "Couldn't load this place.");
      });
    return () => ctrl.abort();
  }, [venueRef]);

  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[720px] mx-auto px-4 py-5 pb-[calc(2rem+var(--safe-bottom))]">
        {error ? (
          <Notice tone="danger">{error}</Notice>
        ) : !v ? (
          <div className="space-y-3" aria-busy>
            <div className="skeleton h-8 w-1/2" />
            <ResultCardSkeleton />
            <ResultCardSkeleton />
          </div>
        ) : (
          <Venue v={v} />
        )}
      </main>
    </>
  );
}

function Venue({ v }: { v: VenueDetail }) {
  const groups = groupByFloor(v.bathrooms, (b) => b.floor);
  const anyFloor = groups.some((g) => g.floor);
  const address = [v.addressLine, v.locality].filter(Boolean).join(", ");
  return (
    <>
      <header>
        <div className="flex items-center gap-2 text-[13px] text-ink-3 mb-1">
          <span>{CATEGORY_LABELS[v.category]}</span>
          {v.isSample && <SampleBadge />}
        </div>
        <h1 className="text-[26px] sm:text-[28px] font-extrabold tracking-tight leading-[1.15] text-ink break-words">{v.name}</h1>
        {address && <p className="mt-1 text-[14.5px] text-ink-2">{address}</p>}
        <p className="mt-1.5 text-[14.5px] font-semibold text-ink-2">
          {v.bathrooms.length} bathroom{v.bathrooms.length === 1 ? "" : "s"} listed{anyFloor ? ", by floor" : ""}
        </p>
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={directionsUrl(v.lat, v.lng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[var(--radius-md)] bg-accent text-white font-semibold hover:bg-accent-hover shadow-sm">
          <Navigation className="size-4.5" aria-hidden />
          Directions to {v.name}
          <span className="sr-only">(opens Google Maps in a new tab)</span>
        </a>
      </div>

      <div className="mt-6 space-y-6">
        {groups.map((g) => (
          <section key={g.floor ?? "none"} aria-labelledby={`floor-${g.floor ?? "none"}`}>
            {anyFloor && (
              <h2 id={`floor-${g.floor ?? "none"}`} className="flex items-center gap-2 text-[17px] font-bold text-ink mb-2">
                <Layers className="size-4.5 text-ink-2" aria-hidden />
                {g.floor ?? "Floor not listed"}
              </h2>
            )}
            <ul className="space-y-2.5">
              {g.items.map((b) => (
                <li key={b.id}>
                  <ResultCard b={b} distance={null} href={`/b/${b.ref}`} withinVenue />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-6 rounded-[var(--radius-lg)] border border-line bg-surface p-4">
        <p className="font-semibold text-ink">Know another bathroom here?</p>
        <p className="mt-0.5 text-[14px] text-ink-2">Pick {v.name} on the map when you add it, and it&apos;ll show up on this page.</p>
        <LinkButton href="/add" variant="secondary" size="sm" className="mt-2.5" icon={<Plus className="size-4" aria-hidden />}>
          Add a bathroom
        </LinkButton>
      </div>
    </>
  );
}
