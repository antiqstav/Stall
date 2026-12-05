"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown = null,
  ) {
    super(message);
  }
  get fields(): Record<string, string> {
    return ((this.details as { fields?: Record<string, string> } | null)?.fields ?? {}) as Record<string, string>;
  }
  get isAuth() {
    return this.status === 401;
  }
}

/**
 * Small fetch wrapper. Never claims success before the server confirms it.
 * Network failures become an honest "offline" error so callers can keep the
 * person's input and offer a retry.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
      credentials: "same-origin",
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    throw new ApiError(
      0,
      offline ? "offline" : "network",
      offline
        ? "You're offline. Nothing was sent — your input is saved on this device, so you can try again when you're connected."
        : "Couldn't reach Stall. Nothing was saved yet — check your connection and try again.",
    );
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const e = (data as { error?: { code: string; message: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, e?.code ?? "http_error", e?.message ?? "Something went wrong. Please try again.", e?.details ?? null);
  }
  return data as T;
}

export function newRequestId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
}
