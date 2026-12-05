"use client";
import { useState } from "react";
import type { SessionUser } from "@/domain/types";
import { LIMITS } from "@/domain/constants";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { cx } from "@/ui/cx";

export function AuthDialog({ open, reason, demo, onDone }: { open: boolean; reason?: string; demo: boolean; onDone: (u: SessionUser | null) => void }) {
  return (
    <Dialog
      open={open}
      onClose={() => onDone(null)}
      title="Sign in to contribute"
      description={reason ?? "Browsing is open to everyone. An account helps keep contributions trustworthy."}
      size="sm"
    >
      {open && <AuthForms demo={demo} onDone={onDone} />}
    </Dialog>
  );
}

export function AuthForms({ demo, onDone }: { demo: boolean; onDone: (u: SessionUser) => void }) {
  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy("form");
    setError(null);
    setFields({});
    try {
      const path = tab === "signin" ? "/api/auth/signin" : "/api/auth/signup";
      const body = tab === "signin" ? { email, password } : { email, password, displayName };
      const res = await api<{ user: SessionUser }>(path, { method: "POST", body });
      onDone(res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else setError("Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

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
    <div className="space-y-4">
      {demo && (
        <div className="rounded-[var(--radius-md)] border border-dashed border-info/40 bg-info-soft/60 p-3.5">
          <p className="text-[14px] font-semibold text-info">Demo mode</p>
          <p className="text-[13.5px] text-ink-2 mt-0.5">
            One-tap demo sign-in uses a shared sample account. It is <strong>not</strong> secure authentication.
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
      )}
      <div role="tablist" aria-label="Account" className="grid grid-cols-2 rounded-[var(--radius-md)] bg-surface-2 p-1">
        {(["signin", "signup"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setError(null);
              setFields({});
            }}
            className={cx("h-10 rounded-[10px] text-[14.5px] font-semibold", tab === t ? "bg-surface shadow-sm text-ink" : "text-ink-2")}
          >
            {t === "signin" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {error && (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        )}
        {tab === "signup" && (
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
          hint={tab === "signup" ? "Private. Never shown publicly." : undefined}
          required
        />
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={tab === "signin" ? "current-password" : "new-password"}
          minLength={tab === "signup" ? LIMITS.passwordMin : undefined}
          hint={tab === "signup" ? `At least ${LIMITS.passwordMin} characters.` : undefined}
          error={fields.password}
          required
        />
        <Button type="submit" size="lg" className="w-full" loading={busy === "form"}>
          {tab === "signin" ? "Sign in" : "Create account"}
        </Button>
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
