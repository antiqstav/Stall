"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { LIMITS } from "@/domain/constants";
import { reviewSchema, fieldErrors } from "@/domain/validation";
import { api, ApiError } from "@/lib/api";
import { useDraft } from "@/lib/draft";
import { localToday } from "@/lib/format";
import { Button } from "@/ui/Button";
import { Checkbox, TextArea, TextField, TriToggle } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { CleanlinessSlider } from "@/ui/Cleanliness";
import { StarInput } from "@/ui/Stars";
import { useToast } from "@/ui/Toast";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { AppHeader } from "../shell/AppHeader";
import { displayName } from "./labels";
import { useBathroom } from "./useBathroom";

type Draft = {
  overall: number | null;
  cleanliness: number | null;
  body: string;
  visitDate: string;
  soap: "yes" | "no" | "unknown";
  paper: "yes" | "no" | "unknown";
  closed: boolean;
  fromServer: boolean;
};

export function RatePage({ bathroomRef }: { bathroomRef: string }) {
  const { data: b, error: loadError } = useBathroom(bathroomRef);
  const id = bathroomRef.split("-")[0];
  const draft = useDraft<Draft>(`review:${id}`, () => ({
    overall: null,
    cleanliness: null,
    body: "",
    visitDate: localToday(),
    soap: "unknown",
    paper: "unknown",
    closed: false,
    fromServer: false,
  }));
  const { withAuth } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const d = draft.value;
  const set = (p: Partial<Draft>) => draft.setValue({ ...d, ...p });

  // Editing: start from the saved review unless there's an unsent local draft.
  useEffect(() => {
    const mine = b?.viewer.myReview;
    if (mine && draft.hydrated && !draft.restored && !d.fromServer) {
       
      draft.setValue({
        overall: mine.overall,
        cleanliness: mine.cleanliness,
        body: mine.body ?? "",
        visitDate: mine.visitDate,
        soap: mine.observations.soap ?? "unknown",
        paper: mine.observations.toiletPaper ?? "unknown",
        closed: mine.observations.temporarilyClosed,
        fromServer: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.viewer.myReview?.id, draft.hydrated]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      overall: d.overall ?? 0,
      cleanliness: d.cleanliness,
      body: d.body,
      visitDate: d.visitDate,
      observations: { soap: d.soap === "unknown" ? null : d.soap, toiletPaper: d.paper === "unknown" ? null : d.paper, temporarilyClosed: d.closed },
    };
    const parsed = reviewSchema(localToday()).safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      const r = await withAuth(
        () => api<{ created: boolean }>(`/api/bathrooms/${id}/review`, { method: "PUT", body: payload }),
        "Sign in to post your rating. What you've entered stays here.",
      );
      draft.clear();
      toast(r.created ? "Thanks! Your rating is live." : "Your review was updated.");
      router.push(`/b/${b?.ref ?? bathroomRef}#reviews-h`);
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setFormError(err.message);
      } else setFormError("Couldn't save your review. Your input is kept — try again.");
    } finally {
      setBusy(false);
    }
  }

  const isEdit = !!b?.viewer.myReview;
  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[600px] mx-auto px-4 py-5 pb-[calc(2rem+var(--safe-bottom))]">
        <Link href={`/b/${b?.ref ?? bathroomRef}`} className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-ink-2 hover:text-ink py-1">
          <ArrowLeft className="size-4" aria-hidden /> Back to bathroom
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink">{isEdit ? "Update your review" : "Rate your visit"}</h1>
        {b ? <p className="text-ink-2 mt-0.5">{displayName(b)}</p> : loadError ? <p className="text-danger mt-1">{loadError.message}</p> : <div className="skeleton h-5 w-1/2 mt-1" />}
        {draft.restored && !d.fromServer && (
          <Notice tone="info" className="mt-4">
            We restored your unsent review from this device.
          </Notice>
        )}
        <form onSubmit={submit} noValidate className="mt-5 space-y-6">
          {formError && (
            <Notice tone="danger" role="alert">
              {formError}
            </Notice>
          )}
          <StarInput label="Overall" required value={d.overall} onChange={(v) => set({ overall: v })} error={errors.overall} />
          <CleanlinessSlider value={d.cleanliness} onChange={(v) => set({ cleanliness: v })} error={errors.cleanliness} />
          <TextField
            label="When did you visit?"
            type="date"
            value={d.visitDate}
            max={localToday()}
            onChange={(e) => set({ visitDate: e.target.value })}
            error={errors.visitDate}
            hint="Approximate is fine. Updating your review later replaces this visit."
          />
          <TextArea
            label="Short review"
            optional
            value={d.body}
            onChange={(e) => set({ body: e.target.value })}
            maxLength={LIMITS.reviewMax}
            rows={4}
            error={errors.body}
            hint="Keep it about the bathroom. No names, photos of people or personal details."
          />
          <fieldset>
            <legend className="text-[15px] font-semibold text-ink">What did you notice?</legend>
            <p className="text-[13.5px] text-ink-3">Optional. These help others know current conditions.</p>
            <div className="mt-1">
              <TriToggle label="Soap available" value={d.soap} onChange={(v) => set({ soap: v })} />
              <TriToggle label="Toilet paper available" value={d.paper} onChange={(v) => set({ paper: v })} />
            </div>
            <div className="mt-2">
              <Checkbox label="It was temporarily closed" checked={d.closed} onChange={(v) => set({ closed: v })} />
            </div>
          </fieldset>
          <p className="text-[13px] text-ink-3">Code confirmations are separate — use “Code worked” on the bathroom page.</p>
          <div className="flex gap-2 sticky bottom-0 bg-bg py-3 border-t border-line">
            <Button type="submit" size="lg" loading={busy} className="flex-1">
              {isEdit ? "Save changes" : "Post rating"}
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}
