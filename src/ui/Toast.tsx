"use client";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";

type ToastTone = "success" | "error" | "info";
type ToastItem = { id: number; tone: ToastTone; message: string };
const Ctx = createContext<(message: string, tone?: ToastTone) => void>(() => {});

/** Toasts double as the app's polite live region for async feedback. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const push = useCallback((message: string, tone: ToastTone = "success") => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-2), { id, tone, message }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), tone === "error" ? 8000 : 4500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        className="fixed z-[2000] left-1/2 -translate-x-1/2 bottom-[calc(1rem+var(--safe-bottom))] flex flex-col gap-2 w-[min(440px,calc(100vw-2rem))] pointer-events-none"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={cx(
              "fade-in pointer-events-auto flex items-start gap-2.5 rounded-[var(--radius-md)] px-4 py-3 shadow-lg text-[14.5px] font-medium",
              t.tone === "error" ? "bg-danger text-white" : "bg-ink text-white",
            )}
          >
            {t.tone === "success" && <CheckCircle2 className="size-5 shrink-0 text-[#8fd3b0]" aria-hidden />}
            {t.tone === "error" && <AlertTriangle className="size-5 shrink-0" aria-hidden />}
            {t.tone === "info" && <Info className="size-5 shrink-0" aria-hidden />}
            <span className="flex-1">{t.message}</span>
            <button className="opacity-70 hover:opacity-100 -mr-1" aria-label="Dismiss" onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
