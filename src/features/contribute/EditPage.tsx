"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import {
  ACCESS_METHOD_LABELS,
  ACCESS_METHODS,
  ACCESS_TYPE_HELP,
  ACCESS_TYPE_LABELS,
  ACCESS_TYPES,
  AMENITIES,
  AMENITY_LABELS,
  CATEGORY_LABELS,
  LIMITS,
  VENUE_CATEGORIES,
  type AccessMethod,
  type AccessType,
  type Amenity,
  type TriState,
  type VenueCategory,
} from "@/domain/constants";
import type { WeeklyHours } from "@/domain/hours";
import type { BathroomDetail } from "@/domain/types";
import { api, ApiError, newRequestId } from "@/lib/api";
import { useDraft } from "@/lib/draft";
import { Button, LinkButton } from "@/ui/Button";
import { ChoiceGroup, SelectField, TextArea, TextField, TriToggle } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { displayName } from "../bathroom/labels";
import { useBathroom } from "../bathroom/useBathroom";
import { AppHeader } from "../shell/AppHeader";
import { HoursEditor } from "./HoursEditor";
import { IndoorFields, indoorDraftFrom, indoorPayload, type IndoorDraft } from "./IndoorFields";

type Form = {
  name: string;
  category: VenueCategory;
  addressLine: string;
  label: string;
  findingInstructions: string;
  indoor: IndoorDraft;
  accessType: AccessType;
  purchaseRequired: TriState;
  accessMethod: AccessMethod;
  venueHours: WeeklyHours | null;
  amenities: Partial<Record<Amenity, TriState>>;
  note: string;
  requestId: string;
};

const fromDetail = (b: BathroomDetail): Form => ({
  name: b.venue.name,
  category: b.venue.category,
  addressLine: b.venue.addressLine ?? "",
  label: b.label ?? "",
  findingInstructions: b.findingInstructions ?? "",
  indoor: indoorDraftFrom(b.indoor),
  accessType: b.accessType,
  purchaseRequired: b.purchaseRequired,
  accessMethod: b.accessMethod,
  venueHours: b.venue.hours,
  amenities: {},
  note: "",
  requestId: newRequestId(),
});

type Result = { applied: string[]; pending: string[] };
const FIELD_NAMES: Record<string, string> = {
  name: "place name",
  category: "category",
  addressLine: "address",
  point: "location",
  label: "bathroom label",
  findingInstructions: "finding instructions",
  indoor: "floor and directions inside",
  accessType: "who can use it",
  purchaseRequired: "purchase requirement",
  accessMethod: "access method",
  venueHours: "hours",
  amenities: "features",
  fee: "fee",
};

export function EditPage({ bathroomRef }: { bathroomRef: string }) {
  const { data: b, error } = useBathroom(bathroomRef);
  const id = bathroomRef.split("-")[0];
  const draft = useDraft<Form | null>(`edit:${id}`, () => null);
  const { withAuth } = useAuth();
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
     
    if (b && draft.hydrated && !draft.value) draft.setValue(fromDetail(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, draft.hydrated]);

  const f = draft.value;
  if (error)
    return (
      <>
        <AppHeader />
        <main id="main" className="max-w-[640px] mx-auto px-4 py-6">
          <Notice tone="danger">{error.message}</Notice>
        </main>
      </>
    );
  if (!b || !f)
    return (
      <>
        <AppHeader />
        <main id="main" className="max-w-[640px] mx-auto px-4 py-6 space-y-3" aria-busy>
          <div className="skeleton h-8 w-1/2" />
          <div className="skeleton h-40 w-full" />
        </main>
      </>
    );
  const set = (p: Partial<Form>) => draft.setValue({ ...f, ...p });
  const orig = fromDetail(b);

  function changes() {
    const c: Record<string, unknown> = {};
    if (f!.name.trim() !== orig.name) c.name = f!.name;
    if (f!.category !== orig.category) c.category = f!.category;
    if (f!.addressLine.trim() !== orig.addressLine) c.addressLine = f!.addressLine;
    if (f!.label.trim() !== orig.label) c.label = f!.label;
    if (f!.findingInstructions.trim() !== orig.findingInstructions) c.findingInstructions = f!.findingInstructions;
    // Drafts saved before indoor directions existed have no `indoor`.
    const indoor = indoorPayload(f!.indoor ?? orig.indoor);
    if (JSON.stringify(indoor) !== JSON.stringify(indoorPayload(orig.indoor))) c.indoor = indoor;
    if (f!.accessType !== orig.accessType) c.accessType = f!.accessType;
    if (f!.purchaseRequired !== orig.purchaseRequired) c.purchaseRequired = f!.purchaseRequired;
    if (f!.accessMethod !== orig.accessMethod) c.accessMethod = f!.accessMethod;
    if (JSON.stringify(f!.venueHours) !== JSON.stringify(orig.venueHours)) c.venueHours = f!.venueHours;
    const am = Object.fromEntries(Object.entries(f!.amenities).filter(([, v]) => v !== "unknown"));
    if (Object.keys(am).length) c.amenities = am;
    return c;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = changes();
    if (!Object.keys(c).length) return setFormError("You haven't changed anything yet.");
    setBusy(true);
    setFormError(null);
    try {
      const r = await withAuth(
        () => api<Result>(`/api/bathrooms/${id}`, { method: "PATCH", body: { clientRequestId: f!.requestId, changes: c, note: f!.note || null } }),
        "Sign in to suggest edits. Your changes stay here.",
      );
      draft.clear();
      setResult(r);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      setFormError(err instanceof ApiError ? err.message : "Couldn't save. Your changes are kept — try again.");
    } finally {
      setBusy(false);
    }
  }

  if (result)
    return (
      <>
        <AppHeader />
        <main id="main" className="max-w-[640px] mx-auto px-4 py-8">
          <h1 className="text-[26px] font-extrabold tracking-tight">Thanks for keeping Stall accurate</h1>
          <div className="mt-4 space-y-3" role="status">
            {result.applied.length > 0 && (
              <Notice tone="success" title="Updated on the listing now">
                {result.applied.map((k) => FIELD_NAMES[k] ?? k).join(", ")}
              </Notice>
            )}
            {result.pending.length > 0 && (
              <Notice tone="info" title="Sent to moderators for review">
                Changes to the {result.pending.map((k) => FIELD_NAMES[k] ?? k).join(", ")} affect the listing&apos;s identity or location, so a moderator checks them first. The public
                listing hasn&apos;t changed yet.
              </Notice>
            )}
          </div>
          <LinkButton href={`/b/${b.ref}`} className="mt-6">
            Back to bathroom
          </LinkButton>
        </main>
      </>
    );

  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[640px] mx-auto px-4 py-5 pb-[calc(2rem+var(--safe-bottom))]">
        <Link href={`/b/${b.ref}`} className="inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-ink-2 hover:text-ink py-1">
          <ArrowLeft className="size-4" aria-hidden /> Back to bathroom
        </Link>
        <h1 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink">Suggest an edit</h1>
        <p className="text-ink-2">{displayName(b)}</p>
        <Notice tone="info" className="mt-4">
          Bathroom details and features update right away. Name, category and address changes are reviewed by a moderator first. To update a code, use the code card.
        </Notice>
        <form onSubmit={submit} className="mt-6 space-y-7" noValidate>
          {formError && (
            <Notice tone="danger" role="alert">
              {formError}
            </Notice>
          )}
          <section className="space-y-4">
            <h2 className="text-lg font-bold">This bathroom</h2>
            <TextField label="Bathroom label" optional value={f.label} onChange={(e) => set({ label: e.target.value })} maxLength={LIMITS.labelMax} hint="E.g. “Ground floor, near elevators”." />
            <IndoorFields value={f.indoor ?? orig.indoor} onChange={(indoor) => set({ indoor })} />
            <TextArea label="Other notes on finding it" optional value={f.findingInstructions} onChange={(e) => set({ findingInstructions: e.target.value })} maxLength={LIMITS.instructionsMax} rows={3} hint="Anything the fields above don't cover, like who to ask for the key." />
            <ChoiceGroup legend="Who can use it?" value={f.accessType} onChange={(v) => set({ accessType: v })} columns={2} options={ACCESS_TYPES.map((t) => ({ value: t, label: ACCESS_TYPE_LABELS[t], description: ACCESS_TYPE_HELP[t] }))} />
            <ChoiceGroup legend="Purchase required?" value={f.purchaseRequired} onChange={(v) => set({ purchaseRequired: v })} columns={3} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unknown", label: "Not sure" }]} />
            <ChoiceGroup legend="How do people get in?" value={f.accessMethod} onChange={(v) => set({ accessMethod: v })} columns={2} options={ACCESS_METHODS.map((m) => ({ value: m, label: ACCESS_METHOD_LABELS[m] }))} />
          </section>
          <section>
            <h2 className="text-lg font-bold">Features you saw</h2>
            <p className="text-[13.5px] text-ink-3">Your report is added to others&apos;. Leave “Not sure” for anything you didn&apos;t check.</p>
            <div className="mt-2">
              {AMENITIES.map((a) => (
                <TriToggle key={a} label={AMENITY_LABELS[a]} value={f.amenities[a] ?? "unknown"} onChange={(v) => set({ amenities: { ...f.amenities, [a]: v } })} />
              ))}
            </div>
          </section>
          <HoursEditor label="Venue hours" value={f.venueHours} onChange={(h) => set({ venueHours: h })} />
          <section className="space-y-4">
            <h2 className="text-lg font-bold">The place</h2>
            <TextField label="Place name" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={LIMITS.nameMax} />
            <SelectField label="Category" value={f.category} onChange={(e) => set({ category: e.target.value as VenueCategory })}>
              {VENUE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </SelectField>
            <TextField label="Street address" optional value={f.addressLine} onChange={(e) => set({ addressLine: e.target.value })} maxLength={160} />
          </section>
          <TextArea label="Note for moderators" optional value={f.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} rows={2} />
          <div className="flex gap-2 sticky bottom-0 bg-bg py-3 border-t border-line">
            <Button variant="secondary" onClick={() => draft.setValue(fromDetail(b))}>
              Reset
            </Button>
            <Button type="submit" loading={busy} className="flex-1" size="lg">
              Submit changes
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}
