"use client";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import type { MeResponse, SessionUser } from "@/domain/types";
import { LIMITS } from "@/domain/constants";
import { api, ApiError } from "@/lib/api";
import { authMessage, authRedirect, EMAIL_VERIFICATION, sendVerifyLink, supabaseBrowser } from "@/lib/supabaseBrowser";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { cx } from "@/ui/cx";

type AuthKind = "supabase" | "local" | null;

export function AuthDialog({ open, reason, auth, onDone }: { open: boolean; reason?: string; auth: AuthKind; onDone: (u: SessionUser | null) => void }) {
  return (
    <Dialog
      open={open}
      onClose={() => onDone(null)}
      title="Sign in to contribute"
      description={reason ?? "Browsing is open to everyone. An account helps keep contributions trustworthy."}
      size="sm"
    >
      {open && (auth === "supabase" ? <AccountForms onDone={onDone} /> : <DemoSignIn onDone={onDone} />)}
    </Dialog>
  );
}

/* ---------------- Demo mode ---------------- */

function DemoSignIn({ onDone }: { onDone: (u: SessionUser) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function demoSignIn(persona: "member" | "moderator") {
    setBusy(persona);
    setError(null);
    try {
      const res = await api<{ user: SessionUser }>("/api/auth/demo", { method: "POST", body: { persona } });
      onDone(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo sign-in failed.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="space-y-3">
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div className="rounded-[var(--radius-md)] border border-dashed border-info/40 bg-info-soft/60 p-3.5">
        <p className="text-[14px] font-semibold text-info">Demo mode</p>
        <p className="text-[13.5px] text-ink-2 mt-0.5">
          One-tap sign-in uses a shared sample account. It is <strong>not</strong> secure authentication. Real accounts with email
          verification are available when Stall is connected to its database.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" loading={busy === "member"} onClick={() => demoSignIn("member")}>
            Continue as demo member
          </Button>
          <Button size="sm" variant="secondary" loading={busy === "moderator"} onClick={() => demoSignIn("moderator")}>
            Demo moderator
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Real accounts (Supabase Auth) ---------------- */

type View = "signin" | "signup" | "forgot" | "check-email" | "reset-sent";

async function loadMe(): Promise<SessionUser | null> {
  return (await api<MeResponse>("/api/me")).user;
}

export function AccountForms({ onDone }: { onDone: (u: SessionUser) => void }) {
  const [view, setView] = useState<View>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [resent, setResent] = useState(false);
  const supabase = supabaseBrowser();
  const toast = useToast();

  const go = (v: View) => {
    setView(v);
    setError(null);
    setFields({});
    setNeedsConfirm(false);
  };
  const here = () => window.location.pathname + window.location.search;

  function validate(): boolean {
    const f: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) f.email = "Enter a valid email address.";
    if (view !== "forgot" && !password) f.password = "Enter your password.";
    if (view === "signup") {
      if (password.length < LIMITS.passwordMin) f.password = `Use at least ${LIMITS.passwordMin} characters.`;
      if (!displayName.trim()) f.displayName = "Add a display name.";
    }
    setFields(f);
    return Object.keys(f).length === 0;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return setError("Sign-in isn't configured on this server yet.");
    if (!validate()) return;
    setBusy(true);
    setError(null);
    setNeedsConfirm(false);
    try {
      const addr = email.trim();
      if (view === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: addr, password });
        if (error) {
          setNeedsConfirm(error.code === "email_not_confirmed");
          return setError(authMessage(error));
        }
        const me = await loadMe();
        if (me) onDone(me);
        else setError("Signed in, but we couldn't load your profile. Please try again.");
      } else if (view === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: addr,
          password,
          options: { data: { display_name: displayName.trim() }, emailRedirectTo: authRedirect(here()) },
        });
        if (error) return setError(authMessage(error));
        if (data.session) {
          // Use the app right away; verifying later adds a checkmark.
          const sent = EMAIL_VERIFICATION ? await sendVerifyLink(addr, here()) : null;
          const me = await loadMe();
          if (me) {
            toast(
              !sent
                ? "Welcome to Stall!"
                : sent.error
                  ? "Welcome to Stall! You can verify your email anytime from your profile."
                  : "Welcome to Stall! We emailed you a link to verify your address — no rush.",
            );
            return onDone(me);
          }
        }
        // No session: the email already has an account (Supabase sends nothing
        // then), or the project still requires confirmation before sign-in.
        setPassword("");
        go("check-email");
      } else if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(addr, { redirectTo: authRedirect("/account/password") });
        // Same answer whether or not the account exists.
        if (error && error.status === 429) return setError(authMessage(error));
        go("reset-sent");
      }
    } catch {
      setError("You seem to be offline. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: authRedirect(here()) } });
    setBusy(false);
    if (error) setError(authMessage(error));
    else setResent(true);
  }

  if (view === "check-email") {
    // Reached when sign-up didn't start a session. Usually the email already
    // has an account, and then no email is sent, so lead with signing in.
    return (
      <div className="space-y-3 text-center py-2" role="status">
        <MailCheck className="size-10 text-accent mx-auto" aria-hidden />
        <p className="text-[17px] font-bold text-ink">You may already have an account</p>
        <p className="text-[14.5px] text-ink-2">
          If <strong className="text-ink">{email.trim()}</strong> already has a Stall account, sign in instead. No email is sent in
          that case.
        </p>
        <Button className="w-full" onClick={() => go("signin")}>
          Sign in
        </Button>
        <p className="text-[13.5px] text-ink-3">
          New here? Check your inbox (and spam) for a confirmation link, open it on any device, then sign in. Whatever you were
          doing is saved.
        </p>
        <button
          type="button"
          className="block mx-auto text-[14px] font-semibold text-accent underline underline-offset-2 py-1"
          onClick={() => go("forgot")}
        >
          Forgot your password?
        </button>
      </div>
    );
  }

  if (view === "reset-sent") {
    return (
      <div className="space-y-3 text-center py-2" role="status">
        <MailCheck className="size-10 text-accent mx-auto" aria-hidden />
        <p className="text-[17px] font-bold text-ink">Check your email</p>
        <p className="text-[14.5px] text-ink-2">
          If an account exists for that email, a link to set a new password is on its way. It works once and expires in an hour.
        </p>
        <button type="button" className="block mx-auto text-[14px] font-semibold text-accent underline underline-offset-2 py-1" onClick={() => go("signin")}>
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {view !== "forgot" ? (
        <div role="tablist" aria-label="Account" className="grid grid-cols-2 rounded-[var(--radius-md)] bg-surface-2 p-1">
          {(["signin", "signup"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={view === t}
              onClick={() => go(t)}
              className={cx("h-10 rounded-[10px] text-[14.5px] font-semibold", view === t ? "bg-surface shadow-sm text-ink" : "text-ink-2")}
            >
              {t === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>
      ) : (
        <div>
          <p className="text-[16px] font-bold text-ink">Reset your password</p>
          <p className="text-[14px] text-ink-2 mt-0.5">We&apos;ll email you a link to choose a new one.</p>
        </div>
      )}
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {error && (
          <Notice tone="danger" role="alert">
            {error}
            {needsConfirm && (
              <>
                {" "}
                <button type="button" className="underline font-semibold" onClick={resend}>
                  Resend confirmation
                </button>
                {resent && " — sent."}
              </>
            )}
          </Notice>
        )}
        {view === "signup" && (
          <TextField
            label="Display name"
            hint="Shown on your reviews. Don't use your email."
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={LIMITS.displayNameMax}
            autoComplete="nickname"
            error={fields.displayName}
            required
          />
        )}
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          inputMode="email"
          error={fields.email}
          hint={
            view === "signup"
              ? EMAIL_VERIFICATION
                ? "Private. Never shown publicly. We'll email a link to verify it — you can start right away."
                : "Private. Never shown publicly."
              : undefined
          }
          required
        />
        {view !== "forgot" && (
          <TextField
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={view === "signin" ? "current-password" : "new-password"}
            minLength={view === "signup" ? LIMITS.passwordMin : undefined}
            hint={view === "signup" ? `At least ${LIMITS.passwordMin} characters.` : undefined}
            error={fields.password}
            required
          />
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {view === "signin" ? "Sign in" : view === "signup" ? "Create account" : "Send reset link"}
        </Button>
        {view === "signin" && (
          <button type="button" className="text-[14px] font-semibold text-accent underline underline-offset-2 py-1" onClick={() => go("forgot")}>
            Forgot password?
          </button>
        )}
        {view === "forgot" && (
          <button type="button" className="text-[14px] font-semibold text-ink-2 underline underline-offset-2 py-1" onClick={() => go("signin")}>
            Back to sign in
          </button>
        )}
        <p className="text-[13px] text-ink-3">
          Your draft and anything you were doing stay right where they are.{" "}
          <a href="/privacy" target="_blank" className="underline underline-offset-2">
            Privacy
          </a>
        </p>
      </form>
    </div>
  );
}
