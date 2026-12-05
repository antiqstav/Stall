"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LIMITS } from "@/domain/constants";
import { authMessage, supabaseBrowser } from "@/lib/supabaseBrowser";
import { Button, LinkButton } from "@/ui/Button";
import { TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { useAuth } from "../auth/AuthProvider";
import { AppHeader } from "../shell/AppHeader";

/**
 * Set a new password. Reached from a reset email (the link signs the person
 * in for this purpose) or from the profile page while signed in.
 */
export function PasswordPage() {
  const { auth, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sb = supabaseBrowser();
    if (!sb) return;
    void sb.auth.getSession().then(({ data }) => setHasSession(!!data.session));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (password.length < LIMITS.passwordMin) f.password = `Use at least ${LIMITS.passwordMin} characters.`;
    if (confirm !== password) f.confirm = "The passwords don't match.";
    setErrors(f);
    if (Object.keys(f).length) return;
    const sb = supabaseBrowser();
    if (!sb) return;
    setBusy(true);
    setError(null);
    const { error } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(authMessage(error));
    toast("Password updated. You're signed in.");
    router.push("/profile");
  }

  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[440px] mx-auto px-4 py-10">
        <h1 className="text-[26px] font-extrabold tracking-tight">Choose a new password</h1>
        {!loading && auth !== "supabase" ? (
          <Notice tone="info" className="mt-4">
            Passwords are only used when Stall is connected to its database. In demo mode, use the demo sign-in.
          </Notice>
        ) : hasSession === false ? (
          <div className="mt-4 space-y-3">
            <Notice tone="warning" title="This link has expired or was already used">
              Reset links work once and expire after an hour. Ask for a new one from the sign-in screen.
            </Notice>
            <LinkButton href="/" variant="secondary">
              Back to Stall
            </LinkButton>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-5 space-y-4">
            {error && (
              <Notice tone="danger" role="alert">
                {error}
              </Notice>
            )}
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint={`At least ${LIMITS.passwordMin} characters. A few words works well.`}
              error={errors.password}
              required
            />
            <TextField
              label="Type it again"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={errors.confirm}
              required
            />
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={hasSession === null}>
              Save new password
            </Button>
            <p className="text-[13px] text-ink-3">
              Other devices stay signed in until their session ends. <Link href="/privacy" className="underline">Privacy</Link>
            </p>
          </form>
        )}
      </main>
    </>
  );
}
