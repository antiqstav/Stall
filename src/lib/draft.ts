"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * State persisted to localStorage so contributions survive reloads,
 * navigation, failed requests and sign-in interruptions. Cleared explicitly
 * after the server confirms success.
 */
export function useDraft<T>(key: string, initial: () => T) {
  const storageKey = `stall:draft:${key}`;
  const [value, setValue] = useState<T>(initial);
  const [restored, setRestored] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { v: T; at: number };
        // Drafts older than 30 days are discarded.
        if (Date.now() - parsed.at < 30 * 86_400_000) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setValue(parsed.v);
          setRestored(true);
        } else localStorage.removeItem(storageKey);
      }
    } catch {
      /* storage unavailable */
    }
    setHydrated(true);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ v: value, at: Date.now() }));
      } catch {
        /* quota or private mode */
      }
    }, 250);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [value, hydrated, storageKey]);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  return { value, setValue, clear, restored, hydrated, dismissRestored: () => setRestored(false) };
}
