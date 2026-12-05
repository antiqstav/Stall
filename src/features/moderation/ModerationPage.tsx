"use client";
import { VerifiedMark } from "@/ui/VerifiedMark";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { REPORT_REASON_LABELS, type ReportReason } from "@/domain/constants";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Badge } from "@/ui/Badge";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { SelectField, TextArea, TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { useAuth } from "../auth/AuthProvider";
import { AppHeader } from "../shell/AppHeader";

type Author = { displayName: string; isSample: boolean; verified?: boolean };
type ReportItem = {
  id: string;
  targetType: "bathroom" | "review" | "code";
  targetId: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  reporter: Author;
  reporterContributions: number;
  bathroom: { id: string; ref: string; name: string; label: string | null; listingStatus: string } | null;
  target: Record<string, unknown> | null;
  otherOpenReports: number;
};
type EditItem = { id: string; bathroomRef: string; bathroomName: string; pending: Record<string, unknown>; note: string | null; createdAt: string; author: Author };
type Queue = { reports: ReportItem[]; edits: EditItem[]; recent: { action: string; target_type: string; reason: string; created_at: string; display_name: string }[] };

type Action = { action: string; targetId: string; title: string; extra?: "status" | "merge"; danger?: boolean };

export function ModerationPage() {
  const { user, loading, requireUser } = useAuth();
  const [q, setQ] = useState<Queue | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  const load = useCallback(async () => {
    try {
      setQ(await api<Queue>("/api/mod"));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "x", "Couldn't load the queue."));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user) void load();
  }, [user, load]);

  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[900px] mx-auto px-4 py-6">
        <h1 className="text-[26px] font-extrabold tracking-tight">Moderation</h1>
        {loading ? (
          <div className="skeleton h-24 mt-4" />
        ) : !user ? (
          <div className="mt-3">
            <p className="text-ink-2">Moderators only. Sign in with a moderator account.</p>
            <Button className="mt-3" onClick={() => requireUser("Sign in with a moderator account.")}>
              Sign in
            </Button>
          </div>
        ) : error ? (
          <Notice tone={error.status === 403 ? "warning" : "danger"} className="mt-4" title={error.status === 403 ? "Moderators only" : "Couldn't load"}>
            {error.message}
          </Notice>
        ) : !q ? (
          <div className="skeleton h-24 mt-4" />
        ) : (
          <div className="mt-5 space-y-8">
            <section aria-labelledby="rep-h">
              <h2 id="rep-h" className="text-lg font-bold">
                Open reports <span className="text-ink-3 font-normal">({q.reports.length})</span>
              </h2>
              {q.reports.length === 0 && <p className="text-ink-2 mt-2">No open reports.</p>}
              <ul className="mt-3 space-y-3">
                {q.reports.map((r) => (
                  <li key={r.id} className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="warning">{r.targetType}</Badge>
                      <strong>{REPORT_REASON_LABELS[r.reason] ?? r.reason}</strong>
                      {r.otherOpenReports > 0 && <Badge tone="danger">+{r.otherOpenReports} other report{r.otherOpenReports > 1 ? "s" : ""}</Badge>}
                      <span className="text-[13px] text-ink-3 ml-auto">{formatDate(r.createdAt)}</span>
                    </div>
                    {r.bathroom && (
                      <p className="mt-1.5 text-[14.5px]">
                        <Link href={`/b/${r.bathroom.ref}`} className="text-accent font-semibold hover:underline" target="_blank">
                          {r.bathroom.name}
                          {r.bathroom.label && ` · ${r.bathroom.label}`}
                        </Link>{" "}
                        <span className="text-ink-3">({r.bathroom.listingStatus.replace(/_/g, " ")})</span>
                      </p>
                    )}
                    {r.details && <p className="mt-1 text-[14px] text-ink-2 whitespace-pre-line">“{r.details}”</p>}
                    {r.target && (
                      <pre className="mt-2 text-[12.5px] bg-surface-2 rounded-md p-2 whitespace-pre-wrap break-words">{JSON.stringify(r.target, null, 1)}</pre>
                    )}
                    <p className="mt-1 text-[12.5px] text-ink-3">
                      Reported by {r.reporter.displayName} · {r.reporterContributions} prior contributions
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setAction({ action: "dismiss_report", targetId: r.id, title: "Dismiss report (restores hidden content if no other reports)" })}>
                        Dismiss
                      </Button>
                      {r.targetType === "code" && (
                        <>
                          <Button size="sm" variant="danger" onClick={() => setAction({ action: "withdraw_code", targetId: r.targetId, title: "Withdraw this code", danger: true })}>
                            Withdraw code
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setAction({ action: "restore_code", targetId: r.targetId, title: "Restore code (it's legitimate)" })}>
                            Restore code
                          </Button>
                        </>
                      )}
                      {r.targetType === "review" && (
                        <>
                          <Button size="sm" variant="danger" onClick={() => setAction({ action: "remove_review", targetId: r.targetId, title: "Remove review", danger: true })}>
                            Remove review
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setAction({ action: "restore_review", targetId: r.targetId, title: "Keep review visible" })}>
                            Keep review
                          </Button>
                        </>
                      )}
                      {r.targetType === "bathroom" && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => setAction({ action: "set_listing_status", targetId: r.targetId, title: "Change listing status", extra: "status" })}>
                            Set status
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setAction({ action: "merge_bathroom", targetId: r.targetId, title: "Merge into another listing", extra: "merge" })}>
                            Merge duplicate
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="edit-h">
              <h2 id="edit-h" className="text-lg font-bold">
                Suggested edits awaiting review <span className="text-ink-3 font-normal">({q.edits.length})</span>
              </h2>
              {q.edits.length === 0 && <p className="text-ink-2 mt-2">Nothing pending.</p>}
              <ul className="mt-3 space-y-3">
                {q.edits.map((e) => (
                  <li key={e.id} className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
                    <Link href={`/b/${e.bathroomRef}`} target="_blank" className="font-semibold text-accent hover:underline">
                      {e.bathroomName}
                    </Link>
                    <pre className="mt-2 text-[12.5px] bg-surface-2 rounded-md p-2 whitespace-pre-wrap">{JSON.stringify(e.pending, null, 1)}</pre>
                    {e.note && <p className="mt-1 text-[14px] text-ink-2">Note: {e.note}</p>}
                    <p className="text-[12.5px] text-ink-3 mt-1">
                      By {e.author.displayName}
                      {e.author.verified && <VerifiedMark size={13} className="ml-1 align-[-2px]" />} · {formatDate(e.createdAt)}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" onClick={() => setAction({ action: "apply_edit", targetId: e.id, title: "Apply this edit" })}>
                        Apply
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setAction({ action: "reject_edit", targetId: e.id, title: "Reject this edit" })}>
                        Reject
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="log-h">
              <h2 id="log-h" className="text-lg font-bold">
                Recent moderation log
              </h2>
              <p className="text-[13px] text-ink-3">Audit entries never include code values.</p>
              <ul className="mt-2 divide-y divide-line text-[14px]">
                {q.recent.length === 0 && <li className="py-2 text-ink-2">No actions yet.</li>}
                {q.recent.map((r, i) => (
                  <li key={i} className="py-2">
                    <strong>{r.action}</strong> on {r.target_type} by {r.display_name} — {r.reason} <span className="text-ink-3">({formatDate(r.created_at)})</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </main>
      {action && <ActionDialog a={action} onClose={() => setAction(null)} onDone={load} />}
    </>
  );
}

function ActionDialog({ a, onClose, onDone }: { a: Action; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState("temporarily_unavailable");
  const [mergeInto, setMergeInto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/mod", {
        method: "POST",
        body: {
          action: a.action,
          targetId: a.targetId,
          reason,
          listingStatus: a.extra === "status" ? status : undefined,
          mergeIntoId: a.extra === "merge" ? mergeInto.trim().split("-")[0] : undefined,
        },
      });
      toast("Done. Recorded in the moderation log.");
      onClose();
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={a.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={a.danger ? "danger" : "primary"} loading={busy} onClick={go}>
            Confirm
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Notice tone="danger" role="alert">{error}</Notice>}
        {a.extra === "status" && (
          <SelectField label="New status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active</option>
            <option value="temporarily_unavailable">Temporarily unavailable</option>
            <option value="permanently_closed">Permanently closed</option>
            <option value="removed">Removed (hidden from everyone)</option>
          </SelectField>
        )}
        {a.extra === "merge" && <TextField label="Listing to keep (id or link ref)" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} hint="Reviews, features and saves move to it. Nothing is deleted." />}
        <TextArea label="Reason (for the audit log)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} />
      </div>
    </Dialog>
  );
}
