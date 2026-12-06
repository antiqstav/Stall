"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, Loader2, Plus, RotateCw, Search, Navigation, List, Map as MapIcon } from "lucide-react";
import { bboxAround, haversineMeters, movedSignificantly, bboxToString, type BBox, type LatLng } from "@/domain/geo";
import type { BathroomSummary, SearchResult } from "@/domain/types";
import { liveRankPenalty } from "@/domain/liveStatus";
import { bestNearbyScore, type SortMode } from "@/domain/ranking";
import { api, ApiError } from "@/lib/api";
import { useIsDesktop, useMediaQuery } from "@/lib/useMedia";
import { useLatest } from "@/lib/useLatest";
import { Button, IconButton, LinkButton } from "@/ui/Button";
import { Wordmark } from "@/ui/Logo";
import { Notice } from "@/ui/Notice";
import { cx } from "@/ui/cx";
import { useAuth } from "../auth/AuthProvider";
import { BathroomDetailView } from "../bathroom/BathroomDetailView";
import { codeLabel, directionsUrl, displayName, openLabel } from "../bathroom/labels";
import { MapView, type FlyRequest } from "../map/MapView";
import { cancelNeedPing, scheduleNeedPing } from "../map/needPing";
import { UserMenu } from "../shell/UserMenu";
import { FilterBar } from "./FilterBar";
import { activeFilterCount, EMPTY_FILTERS, filtersToQuery, type Filters } from "./filters";
import { MobileSheet, type SheetState } from "./MobileSheet";
import { NeedZonesControl, useNeedZones } from "./NeedZones";
import { ResultCard, ResultCardSkeleton, type DistanceInfo } from "./ResultCard";
import { SearchBox } from "./SearchBox";

const DEFAULT_CENTER: LatLng = (() => {
  const raw = process.env.NEXT_PUBLIC_DEFAULT_CENTER;
  const [lat, lng] = (raw ?? "45.5205,-122.679").split(",").map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : { lat: 45.5205, lng: -122.679 };
})();
const DEFAULT_ZOOM = 15;
/** An IP-based area is only city-level, so start wider. */
const APPROX_ZOOM = 13;
const VIEW_KEY = "stall:view";

type ListState = { status: "idle" | "loading" | "ok" | "error"; results: BathroomSummary[]; total: number; truncated: boolean; tooWide: boolean; error?: string };
type LocStatus = "idle" | "locating" | "ok" | "denied" | "unavailable";

/** `approx`: the visitor's rough area from the host's IP lookup, if any. */
export function DiscoveryApp({ approx = null }: { approx?: LatLng | null }) {
  const isDesktop = useIsDesktop();
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 1280px)");
  const { mode } = useAuth();
  const [initialView] = useState(() => {
    const fallback = approx ? { center: approx, zoom: APPROX_ZOOM } : { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
    if (typeof window === "undefined") return fallback;
    try {
      const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "null");
      if (v && Number.isFinite(v.lat)) return { center: { lat: v.lat, lng: v.lng }, zoom: v.zoom };
    } catch {
      /* ignore */
    }
    return fallback;
  });
  const [list, setList] = useState<ListState>({ status: "idle", results: [], total: 0, truncated: false, tooWide: false });
  const [searched, setSearched] = useState<BBox | null>(null);
  const [current, setCurrent] = useState<BBox | null>(null);
  const [view, setView] = useState<{ bbox: BBox; zoom: number } | null>(null);
  const needs = useNeedZones(view);
  useEffect(() => cancelNeedPing, []);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortMode>("best");
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [userLoc, setUserLoc] = useState<LatLng | null>(null);
  const [locStatus, setLocStatus] = useState<LocStatus>("idle");
  const [area, setArea] = useState<{ name: string; center: LatLng } | null>(null);
  const [fly, setFly] = useState<FlyRequest | null>(null);
  const [mapFailed, setMapFailed] = useState<null | "load" | "tiles">(null);
  const [sheet, setSheet] = useState<SheetState>("half");
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const flyKey = useRef(0);
  const pendingFetch = useRef(false);
  const reqId = useRef(0);
  const listTop = useRef<HTMLDivElement>(null);

  const fetchArea = useCallback(
    /** `quiet`: background refresh for live status; keeps the list on screen and ignores errors. */
    async (bbox: BBox, f: Filters = filters, s: typeof sort = sort, quiet = false) => {
      const id = ++reqId.current;
      if (!quiet) {
        setSearched(bbox);
        setList((l) => ({ ...l, status: "loading" }));
      }
      try {
        const qs = filtersToQuery(f);
        const data = await api<Omit<ListState, "status">>(`/api/bathrooms?bbox=${bboxToString(bbox)}&sort=${s}${qs ? `&${qs}` : ""}`);
        if (id !== reqId.current) return; // a newer request superseded this one
        setList({ status: "ok", ...data });
      } catch (err) {
        if (id !== reqId.current || quiet) return;
        setList((l) => ({ ...l, status: "error", error: err instanceof ApiError ? err.message : "Couldn't load bathrooms." }));
      }
    },
    [filters, sort],
  );

  // Restore selection from ?b= (desktop deep link).
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("b");
     
    if (ref) setSelected(ref.split("-")[0]);
  }, []);

  // If the map can't load, keep the list usable with a fixed area.
  useEffect(() => {
    if (mapFailed && !searched) {
       
      void fetchArea(bboxAround(initialView.center, 2500));
    }
  }, [mapFailed, searched, fetchArea, initialView.center]);

  // Live status changes minute to minute: quietly refresh the visible area while the tab is in view.
  const liveRefresh = useLatest({ searched, status: list.status, fetchArea });
  useEffect(() => {
    const t = window.setInterval(() => {
      const { searched: area, status, fetchArea: refetch } = liveRefresh.current;
      if (area && status === "ok" && document.visibilityState === "visible") void refetch(area, undefined, undefined, true);
    }, 60_000);
    return () => window.clearInterval(t);
  }, [liveRefresh]);

  // Refetch when filters or sort change, for the same area.
  const firstFilter = useRef(true);
  useEffect(() => {
    if (firstFilter.current) {
      firstFilter.current = false;
      return;
    }
     
    if (searched) void fetchArea(searched, filters, sort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, sort]);

  const refPoint = useMemo<{ point: LatLng; from: "you" | "area"; name?: string } | null>(
    () => (userLoc ? { point: userLoc, from: "you" } : area ? { point: area.center, from: "area", name: area.name } : null),
    [userLoc, area],
  );

  const results = useMemo(() => {
    const arr = [...list.results];
    if (sort === "distance" && refPoint) arr.sort((a, b) => haversineMeters(refPoint.point, a) - haversineMeters(refPoint.point, b));
    // "Closest & cleanest": measured from you, your searched place, or (failing both) the server already ranked from the map center.
    if (sort === "best" && refPoint)
      arr.sort(
        (a, b) =>
          bestNearbyScore(haversineMeters(refPoint.point, b), b.rating.cleanlinessScore) - liveRankPenalty(b.live) -
          (bestNearbyScore(haversineMeters(refPoint.point, a), a.rating.cleanlinessScore) - liveRankPenalty(a.live)),
      );
    return arr;
  }, [list.results, sort, refPoint]);

  const distanceFor = (b: BathroomSummary): DistanceInfo =>
    refPoint ? { meters: haversineMeters(refPoint.point, b), from: refPoint.from, areaName: refPoint.name } : null;

  const showSearchArea = !!(current && searched && movedSignificantly(searched, current));
  const selectedSummary = results.find((r) => r.id === selected) ?? null;

  function select(id: string | null) {
    setSelected(id);
    const url = new URL(window.location.href);
    const b = results.find((r) => r.id === id);
    if (id && b) url.searchParams.set("b", b.ref);
    else url.searchParams.delete("b");
    window.history.replaceState(null, "", url);
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setLocStatus("unavailable");
      return;
    }
    setLocStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLoc(p);
        setLocStatus("ok");
        setArea(null);
        pendingFetch.current = true;
    setFly({ key: ++flyKey.current, center: p, zoom: 16 });
        if (mapFailed) void fetchArea(bboxAround(p, 1500));
      },
      (err) => setLocStatus(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function onPick(r: SearchResult) {
    if (r.kind === "venue" && r.bathroomRef) {
      if (isDesktop) {
        pendingFetch.current = true;
    setFly({ key: ++flyKey.current, center: r, zoom: 17 });
        setSelected(r.id);
        const url = new URL(window.location.href);
        url.searchParams.set("b", r.bathroomRef);
        window.history.replaceState(null, "", url);
      } else router.push(`/b/${r.bathroomRef}`);
      return;
    }
    const bbox = r.bbox ? { west: r.bbox[0], south: r.bbox[1], east: r.bbox[2], north: r.bbox[3] } : null;
    setArea({ name: r.title, center: { lat: r.lat, lng: r.lng } });
    pendingFetch.current = true;
    setFly({ key: ++flyKey.current, center: r, zoom: 16, bbox: bbox && haversineMeters({ lat: bbox.south, lng: bbox.west }, { lat: bbox.north, lng: bbox.east }) < 20000 ? bbox : null });
    if (mapFailed) void fetchArea(bboxAround(r, 1500));
  }

  // After a search or locate moves the map, fetch once the move ends.
  const onMoveEnd = useCallback(
    (bbox: BBox, center: LatLng, zoom: number) => {
      setCurrent(bbox);
      setView({ bbox, zoom });
      scheduleNeedPing(center, zoom);
      try {
        sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...center, zoom }));
      } catch {
        /* ignore */
      }
      if (pendingFetch.current) {
        pendingFetch.current = false;
        void fetchArea(bbox);
      }
    },
    [fetchArea],
  );


  const hasFilters = activeFilterCount(filters) > 0;

  const listBody = (
    <div className="space-y-3">
      <LocationNotice status={locStatus} onRetry={locate} />
      {mapFailed && (
        <Notice tone="warning" title="The map couldn't load">
          The list below still works. Search for a place or use your location to find bathrooms.
        </Notice>
      )}
      {list.status === "loading" && list.results.length === 0 && (
        <div className="space-y-3" aria-hidden>
          <ResultCardSkeleton />
          <ResultCardSkeleton />
          <ResultCardSkeleton />
        </div>
      )}
      {list.status === "error" && (
        <Notice tone="danger" title="Couldn't load bathrooms" role="alert" action={<Button size="sm" onClick={() => searched && fetchArea(searched)} icon={<RotateCw className="size-4" aria-hidden />}>Try again</Button>}>
          {list.error}
        </Notice>
      )}
      {list.status === "ok" && list.tooWide && <Notice tone="info" title="Zoom in to see bathrooms">This area is too large to search at once.</Notice>}
      {list.status === "ok" && !list.tooWide && results.length === 0 && (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-line-strong bg-surface p-5 text-center">
          {hasFilters ? (
            <>
              <p className="font-semibold text-ink">No bathrooms match these filters here</p>
              <p className="text-[14px] text-ink-2 mt-1">Places with unknown details are left out when you filter. Try fewer filters or a wider area.</p>
              <Button className="mt-3" variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                Clear filters
              </Button>
            </>
          ) : (
            <>
              <p className="font-semibold text-ink">No bathrooms listed in this area yet</p>
              <p className="text-[14px] text-ink-2 mt-1">Know one nearby? Adding it takes about a minute and helps the next person.</p>
              <LinkButton href="/add" className="mt-3" icon={<Plus className="size-4" aria-hidden />}>
                Add a bathroom
              </LinkButton>
            </>
          )}
        </div>
      )}
      {results.length > 0 && (
        <ul className={cx("space-y-3", list.status === "loading" && "opacity-60")} aria-label="Bathrooms" aria-busy={list.status === "loading"}>
          {results.map((b) => (
            <li key={b.id}>
              <ResultCard
                b={b}
                distance={distanceFor(b)}
                selected={selected === b.id}
                href={`/b/${b.ref}`}
                onHover={isDesktop ? setHovered : undefined}
                onSelect={(e) => {
                  if (isDesktop && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                    e.preventDefault();
                    select(b.id);
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {list.truncated && <p className="text-[13px] text-ink-3 text-center">Showing the closest {results.length}. Zoom in to see more.</p>}
      {results.length > 0 && (
        <div className="rounded-[var(--radius-lg)] bg-accent-soft/60 p-4 text-center">
          <p className="text-[14.5px] text-accent-ink font-semibold">Know a bathroom that isn&apos;t here?</p>
          <LinkButton href="/add" variant="quiet" size="sm" className="mt-1" icon={<Plus className="size-4" aria-hidden />}>
            Add it in about a minute
          </LinkButton>
        </div>
      )}
      <footer className="pt-2 pb-4 text-[12.5px] text-ink-3 flex flex-wrap gap-x-3 gap-y-1 justify-center">
        <p className="w-full text-center font-semibold text-accent-ink/80">A better bathroom break.</p>
        <Link href="/about" className="hover:underline">About</Link>
        <Link href="/guidelines" className="hover:underline">Community guidelines</Link>
        <Link href="/privacy" className="hover:underline">Privacy</Link>
      </footer>
    </div>
  );

  const summaryLine = (
    <div className="flex items-center justify-between gap-2 py-2" aria-live="polite">
      <p className="text-[14px] text-ink-2">
        {list.status === "loading" ? (
          <span className="inline-flex items-center gap-1.5"><Loader2 className="size-4 animate-spin" aria-hidden /> Finding bathrooms…</span>
        ) : list.status === "ok" && !list.tooWide ? (
          <>
            <strong className="text-ink">{results.length}</strong> {results.length === 1 ? "bathroom" : "bathrooms"}
            {sort === "rating" ? " · top rated" : sort === "best" ? (refPoint?.from === "you" ? " · closest & cleanest to you" : refPoint ? ` · closest & cleanest near ${refPoint.name}` : " · closest & cleanest") : refPoint ? (refPoint.from === "you" ? " · nearest to you" : ` · near ${refPoint.name}`) : " · in this map area"}
          </>
        ) : (
          " "
        )}
      </p>
      {!isDesktop && !mapFailed && (
        <button className="text-[13.5px] font-semibold text-accent inline-flex items-center gap-1 px-2 py-1" onClick={() => setMobileView((v) => (v === "map" ? "list" : "map"))}>
          {mobileView === "map" ? <><List className="size-4" aria-hidden /> List view</> : <><MapIcon className="size-4" aria-hidden /> Map view</>}
        </button>
      )}
    </div>
  );

  const map = !mapFailed && (
    <MapView
      className="absolute inset-0"
      initialCenter={initialView.center}
      initialZoom={initialView.zoom}
      bathrooms={results}
      selectedId={selected}
      hoveredId={hovered}
      userLocation={userLoc}
      fly={fly}
      bottomInset={isDesktop ? "0px" : sheet === "half" ? "52dvh" : "168px"}
      onSelect={(id) => {
        select(id);
        if (!isDesktop) setSheet("peek");
      }}
      onMoveEnd={onMoveEnd}
      needCells={needs.cells}
      topInset={isDesktop ? 72 : 230}
      onNeedPopup={needs.setPopupOpen}
      onReady={(bbox) => {
        setCurrent(bbox);
        setView({ bbox, zoom: initialView.zoom });
        scheduleNeedPing(initialView.center, initialView.zoom);
        void fetchArea(bbox);
      }}
      onError={(k) => setMapFailed(k)}
    />
  );

  const searchAreaButton = showSearchArea && (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[700]">
      <Button size="sm" className="rounded-full shadow-md" onClick={() => current && fetchArea(current)} icon={<Search className="size-4" aria-hidden />}>
        Search this area
      </Button>
    </div>
  );

  const locateButton = (
    <IconButton variant="surface" label={locStatus === "locating" ? "Finding your location" : "Use my location"} onClick={locate} disabled={locStatus === "locating"} className="shadow-md">
      {locStatus === "locating" ? <Loader2 className="size-5 animate-spin" /> : <LocateFixed className={cx("size-5", locStatus === "ok" && "text-[var(--focus)]")} />}
    </IconButton>
  );

  /* ---------------- Desktop ---------------- */
  if (isDesktop) {
    return (
      <div className="flex flex-none overflow-hidden h-[calc(100dvh-var(--banner-h,0px))]" style={{ ["--banner-h" as string]: mode === "demo" ? "32px" : "0px" }}>
        <aside className={cx("w-[420px] shrink-0 flex flex-col border-r border-line bg-bg", selected && !wide && "hidden")} aria-label="Search and results">
          <div className="px-5 pt-4 pb-3 border-b border-line space-y-3">
            <div className="flex items-center gap-2">
              <Link href="/" aria-label="Stall home" className="rounded-md">
                <Wordmark />
              </Link>
              <div className="ml-auto flex items-center gap-2">
                <LinkButton href="/add" size="sm" icon={<Plus className="size-4" aria-hidden />}>
                  Add a bathroom
                </LinkButton>
                <UserMenu />
              </div>
            </div>
            <div className="flex gap-2">
              <SearchBox near={current} onPick={onPick} className="flex-1" />
              {locateButton}
            </div>
            <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} />
          </div>
          <main id="main" className="relative flex-1 overflow-y-auto overscroll-contain px-5 pb-4" ref={listTop}>
            {summaryLine}
            {listBody}
          </main>
        </aside>
        {selected && (
          <section className="w-[460px] shrink-0 border-r border-line bg-bg overflow-y-auto" aria-label="Bathroom details">
            <BathroomDetailView
              key={selected}
              bathroomRef={selectedSummary?.ref ?? selected}
              variant="panel"
              onClose={() => select(null)}
              distance={selectedSummary ? distanceFor(selectedSummary) : null}
            />
          </section>
        )}
        <div className="relative flex-1 min-w-0 bg-surface-2">
          {map}
          {mapFailed && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center text-ink-2">
              <p>Map unavailable. Use the list to browse and get directions.</p>
            </div>
          )}
          {searchAreaButton}
          {!mapFailed && (
            <div className="absolute top-3 right-3 z-[700]">
              <NeedZonesControl {...needs} />
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ---------------- Mobile ---------------- */
  const listOnly = mapFailed || mobileView === "list";
  return (
    <div className="relative flex-none overflow-hidden flex flex-col h-[calc(100dvh-var(--banner-h,0px))]" style={{ ["--banner-h" as string]: mode === "demo" ? "calc(32px + var(--safe-top))" : "0px" }}>
      <div className="relative z-[850] px-3 pt-[calc(0.5rem+var(--safe-top))] pb-2 bg-gradient-to-b from-bg via-bg/95 to-bg/0 space-y-2">
        <div className="flex items-center gap-2">
          <SearchBox near={current} onPick={onPick} className="flex-1" placeholder="Search a place or address" />
          <LinkButton href="/add" size="md" className="rounded-full h-12 px-3.5 shadow-sm" aria-label="Add a bathroom" icon={<Plus className="size-5" aria-hidden />}>
            Add
          </LinkButton>
          <UserMenu />
        </div>
        <FilterBar filters={filters} onChange={setFilters} sort={sort} onSort={setSort} />
      </div>
      {listOnly ? (
        <main id="main" className="relative flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
          <div className="flex items-center gap-2">
            <div className="flex-1">{summaryLine}</div>
            {locateButton}
          </div>
          {listBody}
        </main>
      ) : (
        <div className="absolute inset-0">
          {map}
          {searchAreaButton && <div className="absolute inset-x-0 top-[124px] z-[700]">{searchAreaButton}</div>}
          <div className="absolute right-3 top-[124px] z-[700]">
            <NeedZonesControl {...needs} compact />
          </div>
          <div className="absolute right-3 z-[750] transition-[bottom]" style={{ bottom: sheet === "peek" ? 184 : sheet === "half" ? "calc(52dvh + 16px)" : 184 }}>
            {locateButton}
          </div>
          {selectedSummary && sheet === "peek" && <PinPreview b={selectedSummary} distance={distanceFor(selectedSummary)} onClose={() => select(null)} />}
          <MobileSheet state={sheet} onState={setSheet} header={summaryLine}>
            <main id="main">{listBody}</main>
          </MobileSheet>
        </div>
      )}
    </div>
  );
}

function PinPreview({ b, distance, onClose }: { b: BathroomSummary; distance: DistanceInfo; onClose: () => void }) {
  const open = openLabel(b);
  const code = codeLabel(b);
  return (
    <div className="absolute inset-x-3 bottom-[180px] z-[820] fade-in rounded-[var(--radius-lg)] bg-surface shadow-lg border border-line p-3.5" role="dialog" aria-label={`Selected: ${displayName(b)}`}>
      <div className="flex items-start gap-2">
        <Link href={`/b/${b.ref}`} className="flex-1 min-w-0">
          <p className="font-bold text-ink leading-snug line-clamp-2">{displayName(b)}</p>
          <p className="text-[13px] text-ink-2 mt-0.5">
            {open.text} · {code.text}
            {distance && <> · {Math.round(distance.meters)} m {distance.from === "you" ? "away" : "from search"}</>}
          </p>
        </Link>
        <button className="size-8 grid place-items-center rounded-full hover:bg-surface-2 text-ink-3" aria-label="Close preview" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <a href={directionsUrl(b.lat, b.lng)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-1.5 h-10 rounded-[var(--radius-md)] bg-accent text-white text-[14.5px] font-semibold">
          <Navigation className="size-4" aria-hidden /> Directions
        </a>
        <LinkButton href={`/b/${b.ref}`} variant="secondary" size="md" className="h-10">
          Details
        </LinkButton>
      </div>
    </div>
  );
}

function LocationNotice({ status, onRetry }: { status: LocStatus; onRetry: () => void }) {
  if (status === "denied")
    return (
      <Notice tone="info" title="Location is off">
        Stall works without it — search for a place or move the map. To use your location, allow it in your browser&apos;s site settings, then{" "}
        <button className="underline font-semibold" onClick={onRetry}>
          try again
        </button>
        .
      </Notice>
    );
  if (status === "unavailable")
    return (
      <Notice tone="info" title="Couldn't get your location">
        Search for a place or move the map instead.{" "}
        <button className="underline font-semibold" onClick={onRetry}>
          Try again
        </button>
      </Notice>
    );
  if (status === "idle")
    return (
      <p className="text-[13px] text-ink-3">
        Tap <LocateFixed className="inline size-3.5 -mt-0.5" aria-label="location" /> to sort by distance from you. Your location is used once, in your browser, and never stored.
      </p>
    );
  return null;
}
