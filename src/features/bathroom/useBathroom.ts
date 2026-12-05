"use client";
import { useCallback, useEffect, useState } from "react";
import type { BathroomDetail } from "@/domain/types";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "../auth/AuthProvider";

export function useBathroom(ref: string | null) {
  const { user } = useAuth();
  const [data, setData] = useState<BathroomDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!ref) return;
      setLoading(true);
      setError(null);
      try {
        const d = await api<BathroomDetail>(`/api/bathrooms/${encodeURIComponent(ref)}`, { signal });
        setData(d);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof ApiError ? err : new ApiError(0, "unknown", "Couldn't load this bathroom."));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [ref],
  );

  // Reload when the bathroom or the signed-in person changes (viewer state differs).
  useEffect(() => {
    const ctrl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(ctrl.signal);
    return () => ctrl.abort();
  }, [load, user?.id]);

  return { data, setData, error, loading, reload: () => load() };
}
