"use client";
import { useRef, useState, type ReactNode } from "react";
import { cx } from "@/ui/cx";

export type SheetState = "peek" | "half" | "full";
const ORDER: SheetState[] = ["peek", "half", "full"];

/**
 * Draggable bottom sheet. The handle is also a button (tap/Enter cycles
 * sizes) so it works without dragging.
 */
export function MobileSheet({ state, onState, header, children }: { state: SheetState; onState: (s: SheetState) => void; header: ReactNode; children: ReactNode }) {
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const heights: Record<SheetState, string> = {
    peek: "168px",
    half: "52dvh",
    full: "calc(100dvh - 128px - var(--safe-top))",
  };

  function onPointerDown(e: React.PointerEvent) {
    start.current = { y: e.clientY, h: ref.current?.getBoundingClientRect().height ?? 0 };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!start.current) return;
    setDrag(Math.max(120, start.current.h + (start.current.y - e.clientY)));
  }
  function onPointerUp(e: React.PointerEvent) {
    if (!start.current) return;
    const moved = Math.abs(e.clientY - start.current.y);
    const h = drag ?? start.current.h;
    start.current = null;
    setDrag(null);
    if (moved < 6) {
      onState(ORDER[(ORDER.indexOf(state) + 1) % ORDER.length]);
      return;
    }
    const vh = window.innerHeight;
    onState(h < vh * 0.32 ? "peek" : h < vh * 0.7 ? "half" : "full");
  }

  return (
    <div
      ref={ref}
      className={cx(
        "absolute inset-x-0 bottom-0 z-[800] bg-bg rounded-t-[var(--radius-xl)] shadow-lg flex flex-col",
        drag == null && "transition-[height] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]",
      )}
      style={{ height: drag != null ? `${drag}px` : heights[state] }}
    >
      <button
        type="button"
        className="touch-none shrink-0 w-full pt-2.5 pb-1 cursor-grab active:cursor-grabbing focus-inset rounded-t-[var(--radius-xl)]"
        aria-label={state === "full" ? "Collapse results list" : "Expand results list"}
        aria-expanded={state !== "peek"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") onState(ORDER[Math.min(2, ORDER.indexOf(state) + 1)]);
          if (e.key === "ArrowDown") onState(ORDER[Math.max(0, ORDER.indexOf(state) - 1)]);
        }}
        onClick={(e) => {
          // Keyboard activation (pointer handled above).
          if (e.detail === 0) onState(ORDER[(ORDER.indexOf(state) + 1) % ORDER.length]);
        }}
      >
        <span className="block mx-auto h-1.5 w-11 rounded-full bg-line-strong" aria-hidden />
      </button>
      <div className="shrink-0 px-4">{header}</div>
      <div className={cx("relative flex-1 min-h-0 px-4 pb-[calc(1rem+var(--safe-bottom))]", state === "peek" ? "overflow-hidden" : "overflow-y-auto overscroll-contain")}>{children}</div>
    </div>
  );
}
