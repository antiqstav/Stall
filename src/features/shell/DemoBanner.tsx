"use client";
import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { useAuth } from "../auth/AuthProvider";

export function DemoBanner() {
  const { mode } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (mode !== "demo") return null;

  async function reset() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/demo/reset", { method: "POST" });
      for (const k of Object.keys(localStorage)) if (k.startsWith("stall:")) localStorage.removeItem(k);
      // Full reload on purpose: clears all in-memory state after a reset.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reset failed.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="relative z-[1100] bg-info text-white text-[13px] pt-[var(--safe-top)]">
        <div className="flex items-center gap-2 px-3 h-8 max-w-[1600px] mx-auto">
          <FlaskConical className="size-3.5 shrink-0" aria-hidden />
          <p className="flex-1 truncate">
            <strong className="font-semibold">Demo mode</strong>
            <span className="opacity-90"> · Listings, codes and reviews are sample data</span>
          </p>
          <button className="underline underline-offset-2 font-semibold shrink-0 px-1 py-1" onClick={() => setConfirm(true)}>
            Reset demo
          </button>
        </div>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset demo data?"
        description="This restores the original sample listings and removes everything added in this demo, including accounts. You'll be signed out."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={reset}>
              Reset demo
            </Button>
          </>
        }
      >
        {error && <p className="text-danger text-sm" role="alert">{error}</p>}
      </Dialog>
    </>
  );
}
