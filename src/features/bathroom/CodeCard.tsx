"use client";
import { Check, Copy, KeyRound, Lock, MessageCircleQuestion, ThumbsDown, ThumbsUp, Flag, HelpCircle } from "lucide-react";
import { useState } from "react";
import { ACCESS_TYPE_LABELS, LIMITS, VERIFY_FAIL_REASON_LABELS, VERIFY_FAIL_REASONS, type VerifyFailReason } from "@/domain/constants";
import { relativeDays } from "@/domain/freshness";
import type { BathroomDetail, PublicCode } from "@/domain/types";
import { accessCodeSchema } from "@/domain/validation";
import { api, ApiError, newRequestId } from "@/lib/api";
import { useDraft } from "@/lib/draft";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Checkbox, TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { cx } from "@/ui/cx";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { codeStatusDescription } from "./labels";
import { ReportDialog } from "./ReportDialog";

export function CodeCard({ b, onChanged }: { b: BathroomDetail; onChanged: () => void }) {
  const [submitOpen, setSubmitOpen] = useState(false);
  if (b.accessMethod === "no_code") return null;
  if (b.accessMethod === "ask_staff") {
    return (
      <section aria-labelledby="access-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
        <h2 id="access-h" className="flex items-center gap-2 font-bold text-ink">
          <MessageCircleQuestion className="size-5 text-ink-2" aria-hidden /> Ask staff for access
        </h2>
        <p className="mt-1 text-[14.5px] text-ink-2">People report that staff unlock or give access on request. There&apos;s no community code.</p>
      </section>
    );
  }
  const code = b.currentCode;
  const unknownMethod = b.accessMethod === "unknown" && !code?.visible;
  return (
    <section aria-labelledby="code-h" className="rounded-[var(--radius-lg)] border border-line bg-surface overflow-hidden">
      <div className="p-4">
        <h2 id="code-h" className="flex items-center gap-2 font-bold text-ink">
          {unknownMethod ? <HelpCircle className="size-5 text-ink-2" aria-hidden /> : <KeyRound className="size-5 text-accent" aria-hidden />}
          {unknownMethod ? "Access method unknown" : "Access code"}
        </h2>
        {code?.visible && code.code ? (
          <VisibleCode b={b} code={code} onChanged={onChanged} onReplace={() => setSubmitOpen(true)} />
        ) : (
          <div className="mt-2">
            {code?.status === "disputed" && (
              <Notice tone="warning" title="The last reported code was disputed">
                {code.failuresSinceLastWorked} people said it didn&apos;t work since it last worked, so it&apos;s hidden. Know the current code? Share it below.
              </Notice>
            )}
            {code?.status === "under_review" && (
              <Notice tone="info" title="Code hidden for review">
                Someone reported this code as sensitive or restricted. A moderator is checking it.
              </Notice>
            )}
            {!code && !unknownMethod && <p className="text-[14.5px] text-ink-2">This door uses a code, but nobody has shared the current one yet.</p>}
            {unknownMethod && <p className="text-[14.5px] text-ink-2">Nobody has reported whether this bathroom needs a code. Been here? Share what you found.</p>}
            <Button className="mt-3" variant="secondary" onClick={() => setSubmitOpen(true)} icon={<KeyRound className="size-4" aria-hidden />}>
              {unknownMethod ? "Add a code" : "I know the code"}
            </Button>
          </div>
        )}
      </div>
      {b.accessType !== "public" && b.accessType !== "unknown" && (
        <p className="px-4 py-2.5 bg-surface-2 text-[13px] text-ink-2 border-t border-line">
          A code doesn&apos;t change the rules: this bathroom is <strong>{ACCESS_TYPE_LABELS[b.accessType].toLowerCase()}</strong>.
        </p>
      )}
      <SubmitCodeDialog open={submitOpen} onClose={() => setSubmitOpen(false)} b={b} onSaved={onChanged} />
    </section>
  );
}

function VisibleCode({ b, code, onChanged, onReplace }: { b: BathroomDetail; code: PublicCode; onChanged: () => void; onReplace: () => void }) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<"worked" | "failed" | null>(null);
  const [failOpen, setFailOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const fresh = codeStatusDescription(code);
  const mine = b.viewer.myVerification?.versionId === code.versionId ? b.viewer.myVerification : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code.code!);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Couldn't copy automatically — select the code to copy it.", "error");
    }
  }

  async function verify(outcome: "worked" | "failed", reason: VerifyFailReason | null = null) {
    setBusy(outcome);
    try {
      const r = await withAuth(
        () => api<{ result: string; superseded: boolean }>(`/api/codes/${code.versionId}/verify`, { method: "POST", body: { outcome, reason } }),
        "Sign in to confirm codes. Each person counts once, which keeps confirmations trustworthy.",
      );
      if (r.superseded) toast("Recorded for the code you used. Note: someone has since submitted a newer code.", "info");
      else if (r.result === "unchanged") toast("You already reported this recently — counted once.", "info");
      else toast(outcome === "worked" ? "Thanks — marked as working." : "Thanks — recorded that it didn't work. It's a report, not proof.");
      setFailOpen(false);
      onChanged();
    } catch (err) {
      if (!(err instanceof AuthCancelled)) toast(err instanceof ApiError ? err.message : "Couldn't save. Try again.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3">
      <div className="flex items-center gap-3">
        <output className="code-value flex-1 min-w-0 text-[30px] font-bold text-ink break-all leading-tight select-all" aria-label={`Code: ${code.code!.split("").join(" ")}`}>
          {code.code}
        </output>
        <Button variant="secondary" onClick={copy} aria-label={copied ? "Code copied" : "Copy code"} icon={copied ? <Check className="size-4 text-accent" aria-hidden /> : <Copy className="size-4" aria-hidden />}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? "Code copied to clipboard" : ""}
      </span>
      <p
        className={cx(
          "mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13.5px] font-semibold",
          fresh.tone === "good" && "bg-accent-soft text-accent-ink",
          fresh.tone === "neutral" && "bg-surface-2 text-ink-2",
          fresh.tone === "warning" && "bg-warn-soft text-warn",
          fresh.tone === "danger" && "bg-danger-soft text-danger",
        )}
      >
        {fresh.text}
      </p>
      <dl className="mt-2 text-[13px] text-ink-3 space-y-0.5">
        <div>
          <dt className="inline">Last known working: </dt>
          <dd className="inline">
            <time dateTime={code.lastWorkedAt}>{new Date(code.lastWorkedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
          </dd>
        </div>
        <div>
          <dt className="inline">Confirmations: </dt>
          <dd className="inline">
            {code.confirmations === 0 ? "none yet besides the person who shared it" : `${code.confirmations} ${code.confirmations === 1 ? "person" : "people"}`}
          </dd>
        </div>
        {code.failuresSinceLastWorked > 0 && code.lastFailedAt && (
          <div className="text-warn font-medium">
            {code.failuresSinceLastWorked} report{code.failuresSinceLastWorked > 1 ? "s" : ""} it didn&apos;t work ({relativeDays(code.lastFailedAt)})
          </div>
        )}
      </dl>

      <div className="mt-4">
        <p className="text-[14px] font-semibold text-ink mb-2" id="did-it-work">
          Did this code work?
          {mine && <span className="font-normal text-ink-3"> · You said it {mine.outcome === "worked" ? "worked" : "didn't work"} {relativeDays(mine.at)}</span>}
        </p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="did-it-work">
          <Button variant="secondary" loading={busy === "worked"} onClick={() => verify("worked")} icon={<ThumbsUp className="size-4" aria-hidden />}>
            Code worked
          </Button>
          <Button variant="secondary" loading={busy === "failed"} onClick={() => setFailOpen(true)} icon={<ThumbsDown className="size-4" aria-hidden />}>
            Didn&apos;t work
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <button className="text-[14px] font-semibold text-accent underline-offset-2 hover:underline py-1" onClick={onReplace}>
            Code changed? Share the new one
          </button>
          <button className="text-[13.5px] text-ink-3 underline-offset-2 hover:underline py-1 inline-flex items-center gap-1" onClick={() => setReportOpen(true)}>
            <Flag className="size-3.5" aria-hidden /> Report code
          </button>
        </div>
      </div>

      <Dialog
        open={failOpen}
        onClose={() => setFailOpen(false)}
        title="What happened?"
        description="A failed attempt is a report, not proof — the venue may have been closed or it may have been the wrong door."
        size="sm"
      >
        <div className="grid gap-2">
          {VERIFY_FAIL_REASONS.map((r) => (
            <Button key={r} variant="secondary" className="justify-start" loading={busy === "failed"} onClick={() => verify("failed", r)}>
              {VERIFY_FAIL_REASON_LABELS[r]}
            </Button>
          ))}
          <Button
            variant="quiet"
            className="mt-1"
            onClick={() => {
              setFailOpen(false);
              onReplace();
            }}
          >
            I know the new code
          </Button>
        </div>
      </Dialog>
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} targetType="code" targetId={code.versionId} onReported={onChanged} />
    </div>
  );
}

export function CodeRules() {
  return (
    <ul className="text-[13px] text-ink-2 list-disc pl-5 space-y-0.5">
      <li>Only share codes for bathrooms people are allowed to use under the venue&apos;s rules.</li>
      <li>Never share residential, employee-only, alarm, or restricted-area codes.</li>
    </ul>
  );
}

function SubmitCodeDialog({ open, onClose, b, onSaved }: { open: boolean; onClose: () => void; b: BathroomDetail; onSaved: () => void }) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const draft = useDraft(`code:${b.id}`, () => ({ code: "", ack: false, requestId: newRequestId(), seenVersion: b.currentCode?.versionId ?? null }));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const d = draft.value;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = accessCodeSchema.safeParse(d.code);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!d.ack) return setError("Confirm this code is for a bathroom people are allowed to use.");
    setBusy(true);
    setError(null);
    try {
      const r = await withAuth(
        () =>
          api<{ outcome: string; raced: boolean }>(`/api/bathrooms/${b.id}/codes`, {
            method: "POST",
            body: { code: d.code, acknowledged: true, clientRequestId: d.requestId, replacesVersionId: d.seenVersion },
          }),
        "Sign in to share a code. Your typed code will still be here.",
      );
      draft.clear();
      draft.setValue({ code: "", ack: false, requestId: newRequestId(), seenVersion: null });
      toast(
        r.outcome === "matched_current"
          ? "That's already the current code — counted as a confirmation."
          : r.raced
            ? "Saved. Someone else also updated the code moments ago; yours is now the newest."
            : "Code saved and now showing on this listing. Thank you!",
      );
      onClose();
      onSaved();
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      setError(err instanceof ApiError ? err.message : "Couldn't save the code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={b.currentCode ? "Share the current code" : "Share the code"} size="sm">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        )}
        <TextField
          label="Code"
          value={d.code}
          onChange={(e) => draft.setValue({ ...d, code: e.target.value })}
          maxLength={LIMITS.codeMax}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          className="[&_input]:code-value [&_input]:text-xl"
          hint="Type it exactly as entered on the keypad, including any # or *. Leading zeros are kept."
        />
        <CodeRules />
        <Checkbox
          checked={d.ack}
          onChange={(v) => draft.setValue({ ...d, ack: v })}
          label="This code is for a bathroom people are allowed to use"
          description="It doesn't override customer-only or ask-permission rules."
        />
        {b.currentCode && <p className="text-[13px] text-ink-3">The previous code is kept privately for moderators, not shown publicly.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} icon={<Lock className="size-4" aria-hidden />}>
            Save code
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
