"use client";
import { useState } from "react";
import { REPORT_REASON_LABELS, REPORT_REASONS, type ReportTarget } from "@/domain/constants";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { ChoiceGroup, TextArea } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";

type Result = { alreadyReported: boolean; publicChange: "none" | "code_hidden" | "review_hidden" };

const TITLES: Record<ReportTarget, string> = {
  bathroom: "Report a problem with this listing",
  review: "Report this review",
  code: "Report this code",
};

export function ReportDialog({
  open,
  onClose,
  targetType,
  targetId,
  onReported,
}: {
  open: boolean;
  onClose: () => void;
  targetType: ReportTarget;
  targetId: string;
  onReported?: (r: Result) => void;
}) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason) return setError("Choose a reason.");
    setBusy(true);
    setError(null);
    try {
      const r = await withAuth(
        () => api<Result>("/api/reports", { method: "POST", body: { targetType, targetId, reason, details: details || null } }),
        "Sign in to send a report. Reports help moderators keep Stall accurate and safe.",
      );
      const msg = r.alreadyReported
        ? "You already reported this. A moderator will review it."
        : r.publicChange === "code_hidden"
          ? "Thanks. The code is hidden while a moderator reviews your report."
          : r.publicChange === "review_hidden"
            ? "Thanks. The review is hidden while a moderator reviews it."
            : "Thanks — report sent to moderators. Nothing changes publicly until they review it.";
      toast(msg);
      onReported?.(r);
      setReason(null);
      setDetails("");
      onClose();
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      setError(err instanceof ApiError ? err.message : "Couldn't send the report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={TITLES[targetType]}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy}>
            Send report
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <Notice tone="danger" role="alert">
            {error}
          </Notice>
        )}
        <ChoiceGroup
          legend="What's wrong?"
          value={reason}
          onChange={setReason}
          options={(REPORT_REASONS[targetType] as readonly string[]).map((r) => ({ value: r, label: REPORT_REASON_LABELS[r as keyof typeof REPORT_REASON_LABELS] }))}
        />
        {targetType === "code" && (
          <p className="text-[13.5px] text-ink-2">
            Reports of residential, employee-only or restricted-area codes hide the code right away while a moderator checks. If the code simply
            didn&apos;t work, use &ldquo;Didn&apos;t work&rdquo; on the code card instead.
          </p>
        )}
        <TextArea label="Details" optional value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} rows={3} hint="Don't include personal information." />
      </div>
    </Dialog>
  );
}
