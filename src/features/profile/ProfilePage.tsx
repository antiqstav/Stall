"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, MailCheck, PlusCircle } from "lucide-react";
import type { BathroomSummary, ReviewDTO } from "@/domain/types";
import { LIMITS } from "@/domain/constants";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { authMessage, EMAIL_VERIFICATION, sendVerifyLink } from "@/lib/supabaseBrowser";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { Stars } from "@/ui/Stars";
import { useToast } from "@/ui/Toast";
import { VerifiedMark } from "@/ui/VerifiedMark";
import { useAuth } from "../auth/AuthProvider";
import { ResultCard } from "../discovery/ResultCard";
import { AppHeader } from "../shell/AppHeader";

type Contributions = {
  counts: { bathrooms: number; reviews: number; codes: number; verifications: number; edits: number; total: number };
  bathrooms: BathroomSummary[];
  reviews: (ReviewDTO & { bathroomRef: string; bathroomName: string })[];
};

export function ProfilePage() {
  const { user, loading, requireUser, setUser, refresh } = useAuth();
  const toast = useToast();
  const [c, setC] = useState<Contributions | null>(null);
  const [saved, setSaved] = useState<BathroomSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [savingName, setSavingName] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(user.displayName);
    Promise.all([api<Contributions>("/api/me/contributions"), api<{ results: BathroomSummary[] }>("/api/me/saved")])
      .then(([a, s]) => {
        setC(a);
        setSaved(s.results);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Couldn't load your profile."));
  }, [user]);

  if (loading) return <Shell><div className="skeleton h-24 w-full" /></Shell>;
  if (!user)
    return (
      <Shell>
        <h1 className="text-[26px] font-extrabold tracking-tight">Your profile</h1>
        <p className="mt-2 text-ink-2">Sign in to see your contributions and saved bathrooms.</p>
        <Button className="mt-4" onClick={() => requireUser()}>
          Sign in
        </Button>
      </Shell>
    );

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setNameError(undefined);
    try {
      const r = await api<{ user: typeof user }>("/api/me", { method: "PATCH", body: { displayName: name } });
      setUser(r.user);
      toast("Display name updated.");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.isAuth) await refresh();
        setNameError(err.fields.displayName ?? err.message);
      }
    } finally {
      setSavingName(false);
    }
  }

  return (
    <Shell>
      <div className="flex items-center gap-4">
        <Avatar name={user.displayName} hue={user.avatarHue} size={64} />
        <div className="min-w-0">
          <h1 className="text-[26px] font-extrabold tracking-tight flex items-center gap-1.5 min-w-0">
            <span className="truncate">{user.displayName}</span>
            {user.emailVerified && <VerifiedMark size={22} />}
          </h1>
          {user.isDemo && <p className="text-[13.5px] font-semibold text-info">Demo account — shared and not secure</p>}
          {c && (
            <p className="text-ink-2">
              {c.counts.total === 0 ? "No contributions yet" : `${c.counts.total} contribution${c.counts.total === 1 ? "" : "s"} — thank you!`}
            </p>
          )}
        </div>
      </div>
      {loadError && <Notice tone="danger" className="mt-4">{loadError}</Notice>}
      {EMAIL_VERIFICATION && !user.isDemo && !user.emailVerified && user.email && <VerifyEmail email={user.email} />}

      {c && (
        <dl className="mt-5 grid grid-cols-3 sm:grid-cols-5 gap-2">
          {[
            ["Bathrooms", c.counts.bathrooms],
            ["Reviews", c.counts.reviews],
            ["Codes", c.counts.codes],
            ["Confirmations", c.counts.verifications],
            ["Edits", c.counts.edits],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[var(--radius-md)] bg-surface border border-line p-3 text-center">
              <dd className="text-[22px] font-extrabold tabular">{v}</dd>
              <dt className="text-[12.5px] text-ink-3">{k}</dt>
            </div>
          ))}
        </dl>
      )}

      <section id="saved" className="mt-8 scroll-mt-20" aria-labelledby="saved-h">
        <h2 id="saved-h" className="text-lg font-bold flex items-center gap-2">
          <Bookmark className="size-5" aria-hidden /> Saved bathrooms
        </h2>
        {!saved ? (
          <div className="skeleton h-20 mt-3" />
        ) : saved.length === 0 ? (
          <p className="mt-2 text-ink-2">Nothing saved yet. Tap the bookmark on any bathroom to keep it here.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {saved.map((b) => (
              <li key={b.id}>
                <ResultCard b={b} distance={null} href={`/b/${b.ref}`} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="added-h">
        <h2 id="added-h" className="text-lg font-bold flex items-center gap-2">
          <PlusCircle className="size-5" aria-hidden /> Bathrooms you added
        </h2>
        {c && c.bathrooms.length === 0 && (
          <p className="mt-2 text-ink-2">
            None yet. <Link href="/add" className="text-accent font-semibold underline-offset-2 hover:underline">Add one you know</Link>.
          </p>
        )}
        <ul className="mt-3 space-y-3">
          {c?.bathrooms.map((b) => (
            <li key={b.id}>
              <ResultCard b={b} distance={null} href={`/b/${b.ref}`} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-labelledby="rev-h">
        <h2 id="rev-h" className="text-lg font-bold">
          Your reviews
        </h2>
        {c && c.reviews.length === 0 && <p className="mt-2 text-ink-2">You haven&apos;t rated a visit yet.</p>}
        <ul className="mt-3 space-y-2">
          {c?.reviews.map((r) => (
            <li key={r.id} className="rounded-[var(--radius-md)] border border-line bg-surface p-3">
              <Link href={`/b/${r.bathroomRef}`} className="font-semibold text-ink hover:underline">
                {r.bathroomName}
              </Link>
              <div className="flex items-center gap-2 mt-1">
                <Stars value={r.overall} />
                <span className="text-[13px] text-ink-3">Visited {formatDate(r.visitDate)}</span>
                {r.moderationState !== "visible" && <span className="text-[12.5px] font-semibold text-warn">{r.moderationState === "removed" ? "Removed by moderator" : "Hidden pending review"}</span>}
              </div>
              {r.body && <p className="text-[14px] text-ink-2 mt-1 line-clamp-2">{r.body}</p>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-ink-3">Your contribution history is only visible to you. Others see your display name on reviews and listings you added.</p>
      </section>

      <section className="mt-10 border-t border-line pt-6 space-y-6" aria-labelledby="acct-h">
        <h2 id="acct-h" className="text-lg font-bold">
          Account
        </h2>
        <form onSubmit={saveName} className="flex gap-2 items-end">
          <TextField label="Display name" className="flex-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.displayNameMax} error={nameError} />
          <Button type="submit" variant="secondary" loading={savingName} disabled={name.trim() === user.displayName}>
            Save
          </Button>
        </form>
        {user.email && (
          <p className="text-[14px] text-ink-2 flex items-center gap-1.5 flex-wrap">
            Email: {user.email} <span className="text-ink-3">(private)</span>
            {user.emailVerified ? (
              <span className="inline-flex items-center gap-1 text-accent font-semibold">
                <VerifiedMark size={15} /> Verified
              </span>
            ) : (
              EMAIL_VERIFICATION && !user.isDemo && <span className="text-ink-3">· not verified yet</span>
            )}
          </p>
        )}
        {!user.isDemo && (
          <p>
            <Link href="/account/password" className="text-[14.5px] font-semibold text-accent underline underline-offset-2">
              Change password
            </Link>
          </p>
        )}
        <div>
          <h3 className="font-semibold">Delete account</h3>
          <p className="text-[14px] text-ink-2 mt-1">
            Removes your email, password, display name, saved bathrooms and reviews immediately. Bathrooms, codes and confirmations you contributed stay on the map, attributed to “Former contributor”.{" "}
            <Link href="/privacy#deletion" className="underline">Details</Link>
          </p>
          <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)} disabled={user.isDemo}>
            Delete my account
          </Button>
          {user.isDemo && <p className="text-[13px] text-ink-3 mt-1">Demo accounts are shared and can&apos;t be deleted. Use “Reset demo” instead.</p>}
        </div>
      </section>
      <DeleteDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </Shell>
  );
}

function VerifyEmail({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setState("sending");
    setError(null);
    const { error } = await sendVerifyLink(email, "/profile");
    if (error) {
      setError(authMessage(error));
      setState("idle");
    } else setState("sent");
  }
  return (
    <section id="verify" className="mt-5 scroll-mt-20 rounded-[var(--radius-md)] border border-line bg-surface p-4" aria-labelledby="verify-h">
      <h2 id="verify-h" className="font-bold flex items-center gap-2">
        <MailCheck className="size-5 text-accent" aria-hidden /> Verify your email
      </h2>
      <p className="text-[14px] text-ink-2 mt-1">
        Everything works without it. Verifying adds a checkmark next to your name on reviews and listings, so others know a real person is behind them.
      </p>
      {error && <p className="mt-2 text-danger text-sm" role="alert">{error}</p>}
      {state === "sent" ? (
        <p className="mt-3 text-[14px] text-ink" role="status">
          Sent to <strong>{email}</strong>. Open the link on any device, then come back here. It can take a minute; check spam too.
        </p>
      ) : (
        <Button className="mt-3" size="sm" variant="secondary" loading={state === "sending"} onClick={send}>
          Send verification link
        </Button>
      )}
    </section>
  );
}

function DeleteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function del() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/me", { method: "DELETE", body: { confirm: text } });
      // Full reload on purpose: clears all in-memory account state.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/?deleted=1");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete your account. Nothing was removed.");
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Delete your account?"
      description="This can't be undone. Your reviews will be deleted and the averages updated."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} disabled={text !== "DELETE"} onClick={del}>
            Delete account
          </Button>
        </>
      }
    >
      <TextField label="Type DELETE to confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      {error && <p className="mt-2 text-danger text-sm" role="alert">{error}</p>}
    </Dialog>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[720px] mx-auto px-4 py-6 pb-[calc(3rem+var(--safe-bottom))]">
        {children}
      </main>
    </>
  );
}

