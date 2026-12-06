"use client";
import { Flame } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BBox } from "@/domain/geo";
import { fetchTilesFor, MIN_MAP_ZOOM, NEED_LABELS, NEED_STYLE, tileBBox, type NeedCell, type NeedTile } from "@/domain/needZones";
import { api } from "@/lib/api";
import { cx } from "@/ui/cx";

const ON_KEY = "stall:need-zones";

/**
 * Whether the need-zone layer is on, and the squares for the current view.
 * Tiles are fetched once per page and cached here (and on the CDN).
 */
export function useNeedZones(view: { bbox: BBox; zoom: number } | null) {
  const [on, setOn] = useState(false);
  const [cells, setCells] = useState<NeedCell[]>([]);
  /** The set of tiles whose squares are on screen; "loading" until it matches the view's. */
  const [shownKey, setShownKey] = useState("");
  /** A square's popup is open: the legend steps aside so it doesn't cover it. */
  const [popupOpen, setPopupOpen] = useState(false);
  /** One request per tile per page, shared while it's in flight. */
  const cache = useRef(new Map<string, Promise<NeedCell[]>>());

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore a saved preference once, after hydration
      setOn(localStorage.getItem(ON_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  function toggle() {
    setOn((v) => {
      try {
        localStorage.setItem(ON_KEY, v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  }

  const tiles = useMemo(() => (on && view ? fetchTilesFor(view.bbox, view.zoom) : []), [on, view]);
  const wantKey = tiles.map(keyOf).join(" ");

  useEffect(() => {
    if (!tiles.length) return;
    let cancelled = false;
    const load = (t: { z: number; x: number; y: number }) => {
      const k = keyOf(t);
      let p = cache.current.get(k);
      if (!p) {
        p = api<NeedTile>(`/api/needs/${k}`)
          .then((r) => r.cells)
          .catch(() => {
            cache.current.delete(k); // try again on the next move
            return [];
          });
        cache.current.set(k, p);
      }
      return p;
    };
    void Promise.all(tiles.map(load)).then((lists) => {
      if (cancelled) return;
      setShownKey(wantKey);
      // Everything in the fetched tiles, not just the view: small pans then change nothing and redraw nothing.
      const all = lists.flat();
      setCells((prev) => (sameCells(prev, all) ? prev : all));
    });
    return () => {
      cancelled = true;
    };
  }, [tiles, wantKey]);

  const tooFar = !!view && view.zoom < MIN_MAP_ZOOM;
  const loading = on && !tooFar && wantKey !== shownKey;
  return { on, toggle, cells: on && !tooFar ? cells : null, inView: on && !tooFar ? cellsInView(cells, view?.bbox ?? null) : [], loading, tooFar, popupOpen, setPopupOpen };
}

const keyOf = (t: { z: number; x: number; y: number }) => `${t.z}/${t.x}/${t.y}`;

function sameCells(a: NeedCell[], b: NeedCell[]) {
  return a.length === b.length && a.every((c, i) => c.z === b[i].z && c.x === b[i].x && c.y === b[i].y && c.level === b[i].level && c.surge === b[i].surge);
}

/** Squares actually inside the view, for the summary line. */
export function cellsInView(cells: NeedCell[], view: BBox | null) {
  if (!view) return cells;
  return cells.filter((c) => {
    const a = tileBBox(c.z, c.x, c.y);
    return a.west < view.east && a.east > view.west && a.south < view.north && a.north > view.south;
  });
}

export function NeedZonesControl({
  on,
  toggle,
  inView,
  loading,
  tooFar,
  popupOpen = false,
  compact = false,
}: {
  on: boolean;
  toggle: () => void;
  inView: NeedCell[];
  loading: boolean;
  tooFar: boolean;
  popupOpen?: boolean;
  /** Phones: a short count instead of the full sentence. */
  compact?: boolean;
}) {
  const shown = inView;
  const surges = shown.filter((c) => c.surge).length;
  const status = !on
    ? ""
    : tooFar
      ? "Zoom in to see where bathrooms are needed."
      : loading
        ? "Loading…"
        : shown.length && compact
          ? `${shown.length} area${shown.length === 1 ? "" : "s"}${surges ? `, ${surges} busier now` : ""}. Tap one for more.`
          : shown.length
          ? `${shown.length} area${shown.length === 1 ? "" : "s"} in view where people look and few bathrooms are listed${surges ? `, ${surges} busier than usual now` : ""}. Tap one to add a bathroom.`
          : compact
            ? "None in view yet."
            : "No high-need areas in view yet.";

  return (
    <div className="flex flex-col items-end gap-2 max-w-[260px]">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        aria-label={compact ? "Need zones" : undefined}
        title={compact ? "Need zones: where bathrooms are needed" : undefined}
        className={cx(
          "inline-flex items-center justify-center gap-1.5 h-10 rounded-full border text-[14px] font-semibold shadow-md",
          compact ? "w-10" : "px-3.5",
          on ? "bg-[#9a3412] border-[#9a3412] text-white" : "bg-surface border-line-strong text-ink hover:bg-surface-2",
        )}
      >
        <Flame className={compact ? "size-5" : "size-4"} aria-hidden />
        {!compact && "Need zones"}
      </button>
      {on && !popupOpen && (
        <div className={cx("rounded-[var(--radius-md)] border border-line bg-surface/95 shadow-md text-ink-2", compact ? "px-2.5 py-1.5 text-[12px]" : "px-3 py-2 text-[12.5px]")}>
          {!tooFar && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1 mb-1" aria-label="Legend">
              {([1, 2, 3] as const).map((l) => (
                <li key={l} className="inline-flex items-center gap-1.5">
                  <span className="inline-block size-3 rounded-[2px]" style={{ background: NEED_STYLE.fill, opacity: NEED_STYLE.opacity[l] }} aria-hidden />
                  {NEED_LABELS[l].replace(" need", "")}
                </li>
              ))}
              <li className="inline-flex items-center gap-1.5">
                <span className="inline-block size-3 rounded-[2px] border-2 border-dashed border-[#9a3412]" aria-hidden />
                Busier now
              </li>
            </ul>
          )}
          <p aria-live="polite">{status}</p>
        </div>
      )}
    </div>
  );
}
