"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { MeResponse, SessionUser } from "@/domain/types";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/ui/Toast";
import { useLatest } from "@/lib/useLatest";
import { EMAIL_VERIFICATION, supabaseBrowser } from "@/lib/supabaseBrowser";
import { AuthDialog } from "./AuthDialog";

export class AuthCancelled extends Error {
  constructor() {
    super("Sign-in cancelled");
  }
}

type AuthCtx = {
  user: SessionUser | null;
  mode: "demo" | "connected" | null;
  /** "supabase" = real accounts; "local" = demo personas. */
  auth: "supabase" | "local" | null;
  geocoder: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setUser: (u: SessionUser | null) => void;
  signOut: () => Promise<void>;
  /** Opens the sign-in dialog if needed. Resolves to the user, or null if cancelled. Page state is untouched. */
  requireUser: (reason?: string) => Promise<SessionUser | null>;
  /**
   * Run an authenticated action. Signs in first if needed, and if the session
   * expired mid-way, asks the person to sign in again and retries once with
   * the same input (requests carry idempotency keys, so retries are safe).
   */
  withAuth: <T>(fn: () => Promise<T>, reason?: string) => Promise<T>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [mode, setMode] = useState<AuthCtx["mode"]>(null);
  const [auth, setAuth] = useState<AuthCtx["auth"]>(null);
  const [geocoder, setGeocoder] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<{ reason?: string } | null>(null);
  const pending = useRef<((u: SessionUser | null) => void) | null>(null);
  const toast = useToast();
  const userRef = useLatest(user);

  const refresh = useCallback(async () => {
    try {
      const me = await api<MeResponse>("/api/me");
      setUser(me.user);
      setMode(me.mode);
      setAuth(me.auth);
      setGeocoder(me.geocoder);
    } catch {
      /* keep browsing usable even if this fails */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  // Verified on another device (say, from the email on a phone)? Pick up the
  // checkmark when this tab comes back into view.
  const awaitingVerify = EMAIL_VERIFICATION && !!user && !user.isDemo && !user.emailVerified;
  useEffect(() => {
    if (!awaitingVerify) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [awaitingVerify, refresh]);

  // Real accounts: follow sign-in/out from other tabs and from email links.
  useEffect(() => {
    if (auth !== "supabase") return;
    const sb = supabaseBrowser();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [auth, refresh]);

  // Arrived from a verification link.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("verified") !== "1") return;
    url.searchParams.delete("verified");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    toast("Email verified. Your checkmark is on.");
  }, [toast]);

  const requireUser = useCallback((reason?: string) => {
    if (userRef.current) return Promise.resolve(userRef.current);
    return new Promise<SessionUser | null>((resolve) => {
      pending.current = resolve;
      setDialog({ reason });
    });
  }, [userRef]);

  const finish = useCallback((u: SessionUser | null) => {
    if (u) setUser(u);
    setDialog(null);
    pending.current?.(u);
    pending.current = null;
  }, []);

  const withAuth = useCallback(
    async <T,>(fn: () => Promise<T>, reason?: string): Promise<T> => {
      const u = await requireUser(reason);
      if (!u) throw new AuthCancelled();
      try {
        return await fn();
      } catch (err) {
        if (err instanceof ApiError && err.isAuth) {
          setUser(null);
          userRef.current = null;
          toast(err.code === "session_expired" ? "Your session expired. Sign in again — your input is still here." : "Please sign in again.", "info");
          const again = await requireUser(reason);
          if (!again) throw new AuthCancelled();
          return fn();
        }
        throw err;
      }
    },
    [requireUser, toast, userRef],
  );

  const signOut = useCallback(async () => {
    if (auth === "supabase") await supabaseBrowser()?.auth.signOut({ scope: "local" });
    await api("/api/auth/signout", { method: "POST" }).catch(() => {});
    setUser(null);
    toast("Signed out.", "info");
  }, [toast, auth]);

  return (
    <Ctx.Provider value={{ user, mode, auth, geocoder, loading, refresh, setUser, signOut, requireUser, withAuth }}>
      {children}
      <AuthDialog open={!!dialog} reason={dialog?.reason} auth={auth} onDone={finish} />
    </Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside AuthProvider");
  return c;
}
