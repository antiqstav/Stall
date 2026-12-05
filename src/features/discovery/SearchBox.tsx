"use client";
import { Loader2, MapPin, Search, Toilet, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { BBox } from "@/domain/geo";
import { bboxToString } from "@/domain/geo";
import type { SearchResult } from "@/domain/types";
import { api } from "@/lib/api";
import { useLatest } from "@/lib/useLatest";
import { cx } from "@/ui/cx";

type Response = { venues: SearchResult[]; places: SearchResult[]; geocoder: "ok" | "failed" | "disabled" | "skipped" };

/**
 * Accessible combobox. Requests are debounced and stale ones aborted, so a
 * slow early response can never overwrite a newer one.
 */
export function SearchBox({
  near,
  onPick,
  placeholder = "Search a place, address or area",
  className,
  autoFocus,
}: {
  near: BBox | null;
  onPick: (r: SearchResult) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [data, setData] = useState<Response | null>(null);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const statusId = useId();
  const nearRef = useLatest(near);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("idle");
      setData(null);
      return;
    }
    const ctrl = new AbortController();
    setState("loading");
    const t = setTimeout(async () => {
      try {
        const near = nearRef.current ? `&near=${bboxToString(nearRef.current)}` : "";
        const res = await api<Response>(`/api/search?q=${encodeURIComponent(term)}${near}`, { signal: ctrl.signal });
        setData(res);
        setActive(-1);
        setState("done");
      } catch (err) {
        if ((err as Error).name !== "AbortError") setState("error");
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, nearRef]);

  const items = [...(data?.venues ?? []), ...(data?.places ?? [])];
  const pick = (r: SearchResult) => {
    onPick(r);
    setQ(r.title);
    setOpen(false);
  };

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) setOpen(true);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      if (active >= 0 && items[active]) {
        e.preventDefault();
        pick(items[active]);
      } else if (items[0]) {
        e.preventDefault();
        pick(items[0]);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const statusText =
    state === "loading"
      ? "Searching…"
      : state === "error"
        ? "Search failed. Check your connection and try again."
        : state === "done"
          ? `${items.length} result${items.length === 1 ? "" : "s"}`
          : "";
  const showPanel = open && q.trim().length >= 2;

  return (
    <div className={cx("relative", className)}>
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-5 text-ink-3 pointer-events-none" aria-hidden />
        <input
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-describedby={statusId}
          aria-label="Search for a place, address or area"
          placeholder={placeholder}
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          className="w-full h-12 rounded-full bg-surface border border-line-strong shadow-sm pl-11 pr-11 text-[16px] text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-3 focus-visible:outline-[var(--focus)] [&::-webkit-search-cancel-button]:hidden"
        />
        {state === "loading" ? (
          <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 size-5 text-ink-3 animate-spin" aria-hidden />
        ) : q ? (
          <button
            type="button"
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 size-9 grid place-items-center rounded-full hover:bg-surface-2"
            onClick={() => {
              setQ("");
              setData(null);
            }}
          >
            <X className="size-4.5 text-ink-2" />
          </button>
        ) : null}
      </div>
      <p id={statusId} className="sr-only" aria-live="polite">
        {statusText}
      </p>
      {showPanel && (
        <div className="fade-in absolute left-0 right-0 mt-2 z-[1200] rounded-[var(--radius-lg)] bg-surface shadow-lg border border-line overflow-hidden">
          <ul id={listId} role="listbox" aria-label="Search results" className="max-h-[min(60dvh,420px)] overflow-y-auto py-1.5">
            {state === "loading" && !data && <li className="px-4 py-3 text-sm text-ink-3">Searching…</li>}
            {state === "error" && (
              <li className="px-4 py-3 text-sm text-danger">Search failed. Check your connection and try again — you can still move the map.</li>
            )}
            {data && data.venues.length > 0 && <GroupLabel>On Stall</GroupLabel>}
            {data?.venues.map((r, i) => (
              <Option key={r.id} id={`${listId}-${i}`} r={r} active={active === i} onPick={pick} icon={<Toilet className="size-4" aria-hidden />} />
            ))}
            {data && data.places.length > 0 && <GroupLabel>Places</GroupLabel>}
            {data?.places.map((r, j) => {
              const i = (data?.venues.length ?? 0) + j;
              return <Option key={r.id} id={`${listId}-${i}`} r={r} active={active === i} onPick={pick} icon={<MapPin className="size-4" aria-hidden />} />;
            })}
            {state === "done" && items.length === 0 && (
              <li className="px-4 py-3 text-sm text-ink-2">No matches. Try a street, neighborhood or city name.</li>
            )}
          </ul>
          {data && (
            <p className="px-4 py-2 border-t border-line text-[12px] text-ink-3">
              {data.geocoder === "ok" && "Places from OpenStreetMap Nominatim."}
              {data.geocoder === "disabled" && "Address search isn't configured — showing Stall listings only."}
              {data.geocoder === "failed" && "Address search is unavailable right now — showing Stall listings only."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <li role="presentation" className="px-4 pt-2 pb-1 text-[11.5px] font-bold uppercase tracking-wider text-ink-3">
      {children}
    </li>
  );
}

function Option({ id, r, active, onPick, icon }: { id: string; r: SearchResult; active: boolean; onPick: (r: SearchResult) => void; icon: React.ReactNode }) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onPick(r)}
      className={cx("flex items-start gap-3 px-4 py-2.5 cursor-pointer", active ? "bg-accent-soft" : "hover:bg-surface-2")}
    >
      <span className="mt-0.5 text-ink-3">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-ink truncate">{r.title}</span>
        {r.subtitle && <span className="block text-[13px] text-ink-3 truncate">{r.subtitle}</span>}
      </span>
    </li>
  );
}
