"use client";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Crosshair, Loader2, MapPin, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  ACCESS_METHOD_LABELS,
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
import { isValidLatLng, type LatLng } from "@/domain/geo";
import type { WeeklyHours } from "@/domain/hours";
import type { BathroomDetail, DuplicateCandidate, SearchResult } from "@/domain/types";
import { accessCodeSchema } from "@/domain/validation";
import { api, ApiError, newRequestId } from "@/lib/api";
import { useDraft } from "@/lib/draft";
import { formatDistance, localToday } from "@/lib/format";
import { Button, LinkButton } from "@/ui/Button";
import { Checkbox, ChoiceGroup, SelectField, TextArea, TextField, TriToggle } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { StarInput } from "@/ui/Stars";
import { cx } from "@/ui/cx";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { CodeRules } from "../bathroom/CodeCard";
import { displayName } from "../bathroom/labels";
import { SearchBox } from "../discovery/SearchBox";
import { PinPicker } from "../map/PinPicker";
import { AppHeader } from "../shell/AppHeader";
import { HoursEditor } from "./HoursEditor";
import { EMPTY_INDOOR_DRAFT, IndoorFields, indoorPayload, type IndoorDraft } from "./IndoorFields";

type Draft = {
  step: 1 | 2 | 3 | 4;
  requestId: string;
  point: LatLng | null;
  pointSource: "search" | "gps" | "map" | "venue" | null;
  venueId: string | null;
  venueName: string | null;
  name: string;
  category: VenueCategory;
  addressLine: string;
  locality: string;
  label: string;
  findingInstructions: string;
  indoor: IndoorDraft;
  accessMethod: AccessMethod | null;
  code: string;
  codeAck: boolean;
  accessType: AccessType;
  purchaseRequired: TriState;
  feeStatus: "free" | "paid" | "unknown";
  feeAmount: string;
  feeCurrency: string;
  amenities: Partial<Record<Amenity, TriState>>;
  hours: WeeklyHours | null;
  rating: number | null;
  distinctFrom: string[];
};

const DEFAULT_POINT: LatLng = { lat: 45.5205, lng: -122.679 };

function newDraft(): Draft {
  return {
    step: 1,
    requestId: newRequestId(),
    point: null,
    pointSource: null,
    venueId: null,
    venueName: null,
    name: "",
    category: "other",
    addressLine: "",
    locality: "",
    label: "",
    findingInstructions: "",
    indoor: EMPTY_INDOOR_DRAFT,
    accessMethod: null,
    code: "",
    codeAck: false,
    accessType: "unknown",
    purchaseRequired: "unknown",
    feeStatus: "unknown",
    feeAmount: "",
    feeCurrency: "USD",
    amenities: {},
    hours: null,
    rating: null,
    distinctFrom: [],
  };
}

const STEPS = ["Location", "Name", "Access", "Details"];

/** `approx`: the visitor's rough area from the host's IP lookup, if any. */
export function AddWizard({ approx = null }: { approx?: LatLng | null }) {
  const draft = useDraft<Draft>("add", newDraft);
  const d = draft.value;
  const set = (p: Partial<Draft>) => draft.setValue({ ...d, ...p });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ b: BathroomDetail; ratingSaved: boolean | null } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [d.step]);

  function go(step: Draft["step"]) {
    setErrors({});
    set({ step });
    window.scrollTo({ top: 0 });
  }

  function next() {
    const e: Record<string, string> = {};
    if (d.step === 1 && !d.point) e.point = "Choose a location: search, use your location, or place the pin on the map.";
    if (d.step === 2 && !d.name.trim()) e.name = "Add the place name.";
    if (d.step === 3) {
      if (!d.accessMethod) e.accessMethod = "Choose how people get in, or pick “I don't know”.";
      if (d.accessMethod === "code" && d.code.trim()) {
        const r = accessCodeSchema.safeParse(d.code);
        if (!r.success) e.code = r.error.issues[0].message;
        else if (!d.codeAck) e.codeAck = "Confirm this code is for a bathroom people are allowed to use.";
      }
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    go((d.step + 1) as Draft["step"]);
  }

  if (done) return <Success b={done.b} ratingSaved={done.ratingSaved} onAnother={() => { draft.clear(); draft.setValue(newDraft()); setDone(null); }} />;

  return (
    <>
      <AppHeader showAdd={false} />
      <main id="main" className="flex-1 w-full max-w-[640px] mx-auto px-4 py-5 pb-[calc(2rem+var(--safe-bottom))]">
        <div className="flex items-center justify-between">
          <p className="text-[13.5px] font-semibold text-ink-3">
            Step {d.step} of 4 · {STEPS[d.step - 1]}
          </p>
          {(d.point || d.name) && (
            <button
              className="text-[13.5px] text-ink-3 underline underline-offset-2 py-1"
              onClick={() => {
                draft.clear();
                draft.setValue(newDraft());
              }}
            >
              Start over
            </button>
          )}
        </div>
        <ol className="mt-2 grid grid-cols-4 gap-1.5" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className={cx("h-1.5 rounded-full", i < d.step ? "bg-accent" : "bg-surface-3")} aria-current={i + 1 === d.step ? "step" : undefined}>
              <span className="sr-only">
                {s}
                {i + 1 < d.step ? " (done)" : i + 1 === d.step ? " (current)" : ""}
              </span>
            </li>
          ))}
        </ol>
        {draft.restored && d.step > 1 && (
          <Notice tone="info" className="mt-4">
            We restored your unfinished bathroom from this device.
          </Notice>
        )}

        {d.step === 1 && <StepLocation d={d} set={set} error={errors.point} headingRef={headingRef} approx={approx} />}
        {d.step === 2 && <StepName d={d} set={set} errors={errors} headingRef={headingRef} />}
        {d.step === 3 && <StepAccess d={d} set={set} errors={errors} headingRef={headingRef} />}
        {d.step === 4 && <StepDetails d={d} set={set} headingRef={headingRef} onDone={(b, ratingSaved) => { draft.clear(); setDone({ b, ratingSaved }); }} />}

        {d.step < 4 && (
          <div className="mt-8 flex gap-2 sticky bottom-0 bg-bg py-3 border-t border-line">
            {d.step > 1 && (
              <Button variant="secondary" size="lg" onClick={() => go((d.step - 1) as Draft["step"])} icon={<ArrowLeft className="size-4" aria-hidden />}>
                Back
              </Button>
            )}
            <Button size="lg" className="flex-1" onClick={next}>
              Continue <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
        )}
      </main>
    </>
  );
}

type StepProps = { d: Draft; set: (p: Partial<Draft>) => void; headingRef: React.RefObject<HTMLHeadingElement | null> };

function StepHeading({ headingRef, children, sub }: { headingRef: StepProps["headingRef"]; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mt-5 mb-5">
      <h1 ref={headingRef} tabIndex={-1} className="text-[26px] font-extrabold tracking-tight text-ink outline-none">
        {children}
      </h1>
      {sub && <p className="text-ink-2 mt-1">{sub}</p>}
    </div>
  );
}

function StepLocation({ d, set, error, headingRef, approx }: StepProps & { error?: string; approx: LatLng | null }) {
  const [gps, setGps] = useState<"idle" | "locating" | "denied" | "failed">("idle");
  const [recenter, setRecenter] = useState(0);
  const [initial] = useState<LatLng>(() => {
    try {
      // From a need zone's "Add a bathroom here".
      const near = new URLSearchParams(window.location.search).get("near")?.split(",").map(Number);
      if (near?.length === 2 && isValidLatLng({ lat: near[0], lng: near[1] })) return { lat: near[0], lng: near[1] };
      const v = JSON.parse(sessionStorage.getItem("stall:view") ?? "null");
      if (v && Number.isFinite(v.lat)) return { lat: v.lat, lng: v.lng };
    } catch {
      /* ignore */
    }
    return approx ?? DEFAULT_POINT;
  });

  function useGps() {
    if (!("geolocation" in navigator)) return setGps("failed");
    setGps("locating");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set({ point: { lat: p.coords.latitude, lng: p.coords.longitude }, pointSource: "gps", venueId: null, venueName: null });
        setRecenter((k) => k + 1);
        setGps("idle");
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? "denied" : "failed"),
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  }

  function onPick(r: SearchResult) {
    if (r.kind === "venue") {
      // An existing Stall venue: add another bathroom there.
      const venueName = r.title.split(" · ")[0];
      set({ point: { lat: r.lat, lng: r.lng }, pointSource: "venue", venueId: null, venueName, name: venueName });
      void api<BathroomDetail>(`/api/bathrooms/${r.id}`)
        .then((b) => set({ point: { lat: r.lat, lng: r.lng }, pointSource: "venue", venueId: b.venueId, venueName: b.venue.name, name: b.venue.name, category: b.venue.category }))
        .catch(() => undefined);
    } else {
      set({ point: { lat: r.lat, lng: r.lng }, pointSource: "search", venueId: null, venueName: null, name: d.name || r.title, addressLine: d.addressLine || (r.subtitle?.split(",")[0] ?? "") });
    }
    setRecenter((k) => k + 1);
  }

  return (
    <section>
      <StepHeading headingRef={headingRef} sub="Where is the bathroom? You can fine-tune the pin on the map.">
        Add a bathroom
      </StepHeading>
      <div className="space-y-3">
        <SearchBox near={null} onPick={onPick} placeholder="Search the place or address" />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={useGps} loading={gps === "locating"} icon={<Crosshair className="size-4" aria-hidden />}>
            Use my current location
          </Button>
          {!d.point && (
            <Button
              variant="ghost"
              onClick={() => {
                set({ point: initial, pointSource: "map" });
                setRecenter((k) => k + 1);
              }}
              icon={<MapPin className="size-4" aria-hidden />}
            >
              Drop a pin on the map
            </Button>
          )}
        </div>
        {gps === "denied" && <Notice tone="info">Location permission is off. Search for the place or place the pin on the map instead.</Notice>}
        {gps === "failed" && <Notice tone="info">Couldn&apos;t get your location. Search or place the pin instead.</Notice>}
        <p className="text-[13px] text-ink-3">Your location is only used to place this pin. It is saved as the bathroom&apos;s location, not as your history.</p>
      </div>
      {d.point && (
        <div className="mt-4">
          <PinPicker className="h-[320px] rounded-[var(--radius-lg)] overflow-hidden border border-line" value={d.point} onChange={(p) => set({ point: { lat: p.lat, lng: p.lng }, pointSource: d.pointSource === "venue" ? "venue" : "map" })} recenterKey={recenter} />
          <Notice tone="success" className="mt-3" role="status" title="Location selected">
            {d.venueName ? <>Adding a bathroom at <strong>{d.venueName}</strong>. </> : null}
            Pin at {d.point.lat.toFixed(5)}, {d.point.lng.toFixed(5)}. Drag the pin or tap the map to adjust.
          </Notice>
        </div>
      )}
      {error && (
        <p className="mt-3 text-danger font-medium" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function StepName({ d, set, errors, headingRef }: StepProps & { errors: Record<string, string> }) {
  return (
    <section className="space-y-5">
      <StepHeading headingRef={headingRef} sub="The name people would look for.">
        What&apos;s this place?
      </StepHeading>
      {d.venueId && (
        <Notice tone="info">
          Adding another bathroom at <strong>{d.venueName}</strong>. Give it a label so people can tell them apart.{" "}
          <button className="underline font-semibold" onClick={() => set({ venueId: null, venueName: null })}>
            It&apos;s a different place
          </button>
        </Notice>
      )}
      <TextField label="Place name" value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={LIMITS.nameMax} error={errors.name} disabled={!!d.venueId} placeholder="e.g. Riverside Library" autoComplete="off" />
      {!d.venueId && (
        <SelectField label="Type of place" value={d.category} onChange={(e) => set({ category: e.target.value as VenueCategory })}>
          {VENUE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </SelectField>
      )}
      <TextField label="Which bathroom?" optional value={d.label} onChange={(e) => set({ label: e.target.value })} maxLength={LIMITS.labelMax} hint="Useful if there's more than one, e.g. “Ground floor, near elevators”." />
      <IndoorFields value={d.indoor ?? EMPTY_INDOOR_DRAFT} onChange={(indoor) => set({ indoor })} />
      <TextArea label="Other notes on finding it" optional value={d.findingInstructions} onChange={(e) => set({ findingInstructions: e.target.value })} maxLength={LIMITS.instructionsMax} rows={3} placeholder="Inside the café, past the counter." hint="Anything else, like who to ask for the key." />
      {!d.venueId && (
        <TextField label="Street address" optional value={d.addressLine} onChange={(e) => set({ addressLine: e.target.value })} maxLength={160} hint="Skip it for parks and places without one — the pin is enough." />
      )}
    </section>
  );
}

function StepAccess({ d, set, errors, headingRef }: StepProps & { errors: Record<string, string> }) {
  return (
    <section className="space-y-5">
      <StepHeading headingRef={headingRef} sub="Bathrooms without a code are just as useful to list.">
        How do people get in?
      </StepHeading>
      <ChoiceGroup
        legend="Access method"
        value={d.accessMethod}
        onChange={(v) => set({ accessMethod: v })}
        error={errors.accessMethod}
        options={[
          { value: "no_code", label: ACCESS_METHOD_LABELS.no_code, description: "The door isn't locked with a code." },
          { value: "code", label: ACCESS_METHOD_LABELS.code, description: "A keypad or lock code. Add it if you know it." },
          { value: "ask_staff", label: ACCESS_METHOD_LABELS.ask_staff, description: "Staff unlock it or hand over a key." },
          { value: "unknown", label: ACCESS_METHOD_LABELS.unknown, description: "That's fine — others can fill it in." },
        ]}
      />
      {d.accessMethod === "code" && (
        <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-4 space-y-3">
          <TextField
            label="Code"
            optional
            value={d.code}
            onChange={(e) => set({ code: e.target.value })}
            maxLength={LIMITS.codeMax}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            error={errors.code}
            className="[&_input]:code-value [&_input]:text-xl"
            hint="Exactly as entered, including # or * and leading zeros. Leave blank if you don't know it."
          />
          {d.code.trim() && (
            <>
              <CodeRules />
              <Checkbox checked={d.codeAck} onChange={(v) => set({ codeAck: v })} label="This code is for a bathroom people are allowed to use" description="It doesn't override customer-only or ask-permission rules." />
              {errors.codeAck && <p className="text-danger text-[13.5px] font-medium" role="alert">{errors.codeAck}</p>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function StepDetails({ d, set, headingRef, onDone }: StepProps & { onDone: (b: BathroomDetail, ratingSaved: boolean | null) => void }) {
  const { withAuth } = useAuth();
  const [dupes, setDupes] = useState<DuplicateCandidate[] | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!d.point) return;
    const ctrl = new AbortController();
    api<{ candidates: DuplicateCandidate[] }>("/api/bathrooms/duplicates", {
      method: "POST",
      body: { lat: d.point.lat, lng: d.point.lng, name: d.name, label: d.label || null, venueId: d.venueId },
      signal: ctrl.signal,
    })
      .then((r) => setDupes(r.candidates))
      .catch(() => setDupes([]))
      .finally(() => setChecking(false));
    return () => ctrl.abort();
  }, [d.point, d.name, d.label, d.venueId]);

  const unresolved = (dupes ?? []).filter((c) => c.strong && !d.distinctFrom.includes(c.id));

  async function submit() {
    if (!d.point || !d.accessMethod) return;
    setBusy(true);
    setError(null);
    const fee =
      d.feeStatus === "paid"
        ? { status: "paid", amountMinor: d.feeAmount ? Math.round(Number(d.feeAmount) * 100) : null, currency: d.feeAmount ? d.feeCurrency.toUpperCase() : null }
        : { status: d.feeStatus };
    const amenities = Object.fromEntries(Object.entries(d.amenities).filter(([, v]) => v !== "unknown"));
    const body = {
      clientRequestId: d.requestId,
      venueId: d.venueId,
      venue: d.venueId
        ? null
        : {
            name: d.name,
            category: d.category,
            lat: d.point.lat,
            lng: d.point.lng,
            addressLine: d.addressLine || null,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
            hours: d.hours,
          },
      point: d.point,
      bathroom: {
        label: d.label || null,
        findingInstructions: d.findingInstructions || null,
        indoor: indoorPayload(d.indoor ?? EMPTY_INDOOR_DRAFT),
        accessType: d.accessType,
        purchaseRequired: d.purchaseRequired,
        fee,
        accessMethod: d.accessMethod,
        hours: d.venueId ? d.hours : null,
        amenities,
      },
      code: d.accessMethod === "code" && d.code.trim() ? d.code : null,
      codeAcknowledged: d.codeAck,
      acknowledgedDistinctFrom: d.distinctFrom,
    };
    try {
      const res = await withAuth(
        () => api<{ bathroom: BathroomDetail }>("/api/bathrooms", { method: "POST", body }),
        "Sign in to add this bathroom. Everything you've entered stays here.",
      );
      let ratingSaved: boolean | null = null;
      if (d.rating) {
        try {
          await api(`/api/bathrooms/${res.bathroom.id}/review`, { method: "PUT", body: { overall: d.rating, visitDate: localToday() } });
          ratingSaved = true;
        } catch {
          ratingSaved = false;
        }
      }
      onDone(res.bathroom, ratingSaved);
    } catch (err) {
      if (err instanceof AuthCancelled) return;
      if (err instanceof ApiError && err.code === "possible_duplicate") {
        setDupes((err.details as { candidates: DuplicateCandidate[] }).candidates);
        setError("This looks like a bathroom that's already listed. Check the matches below.");
      } else setError(err instanceof ApiError ? err.message : "Couldn't save. Your entries are kept — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <StepHeading headingRef={headingRef} sub="All optional. Add what you know, then save.">
        Anything else?
      </StepHeading>

      {checking ? (
        <p className="text-[14px] text-ink-3 inline-flex items-center gap-2">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Checking for existing listings nearby…
        </p>
      ) : (
        dupes &&
        dupes.length > 0 && (
          <div className={cx("rounded-[var(--radius-lg)] border p-4", unresolved.length ? "border-warn/40 bg-warn-soft" : "border-line bg-surface")} role={unresolved.length ? "alert" : undefined}>
            <h2 className="font-bold text-ink">{unresolved.length ? "Is it one of these?" : "Already listed nearby"}</h2>
            <p className="text-[14px] text-ink-2 mt-0.5">If your bathroom is already on Stall, update that listing instead. Different floors or entrances count as separate bathrooms.</p>
            <ul className="mt-3 space-y-2">
              {dupes.map((c) => (
                <li key={c.id} className="rounded-[var(--radius-md)] bg-surface border border-line p-3">
                  <p className="font-semibold text-ink">
                    {c.name}
                    {c.label && <span className="font-normal text-ink-2"> · {c.label}</span>}
                  </p>
                  <p className="text-[13px] text-ink-3">
                    {formatDistance(c.distanceM)} from your pin · {c.reason === "same_venue" ? "same place" : c.reason === "same_name_nearby" ? "similar name" : "very close by"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <LinkButton href={`/b/${c.ref}`} size="sm" variant="secondary">
                      That&apos;s it — open listing
                    </LinkButton>
                    {c.strong && (
                      <Button
                        size="sm"
                        variant={d.distinctFrom.includes(c.id) ? "primary" : "ghost"}
                        aria-pressed={d.distinctFrom.includes(c.id)}
                        onClick={() => set({ distinctFrom: d.distinctFrom.includes(c.id) ? d.distinctFrom.filter((x) => x !== c.id) : [...d.distinctFrom, c.id] })}
                      >
                        {d.distinctFrom.includes(c.id) ? "✓ Mine is different" : "Mine is a different bathroom"}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {unresolved.length > 0 && <p className="mt-2 text-[13px] text-warn font-medium">Tip: give yours a label (step 2) like “Upstairs” if it&apos;s another bathroom at the same place.</p>}
          </div>
        )
      )}

      <ChoiceGroup legend="Who can use it?" value={d.accessType} onChange={(v) => set({ accessType: v })} columns={2} options={ACCESS_TYPES.map((t) => ({ value: t, label: ACCESS_TYPE_LABELS[t], description: ACCESS_TYPE_HELP[t] }))} />
      <ChoiceGroup legend="Purchase required?" value={d.purchaseRequired} onChange={(v) => set({ purchaseRequired: v })} columns={3} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unknown", label: "Not sure" }]} />
      <div className="space-y-3">
        <ChoiceGroup legend="Is there a fee to use it?" value={d.feeStatus} onChange={(v) => set({ feeStatus: v })} columns={3} options={[{ value: "free", label: "Free" }, { value: "paid", label: "Paid" }, { value: "unknown", label: "Not sure" }]} />
        {d.feeStatus === "paid" && (
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <TextField label="Amount" optional inputMode="decimal" value={d.feeAmount} onChange={(e) => set({ feeAmount: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0.50" />
            <TextField label="Currency" value={d.feeCurrency} onChange={(e) => set({ feeCurrency: e.target.value.toUpperCase().slice(0, 3) })} maxLength={3} />
          </div>
        )}
      </div>
      <fieldset>
        <legend className="text-[15px] font-semibold">Features you noticed</legend>
        <p className="text-[13.5px] text-ink-3">Leave “Not sure” for anything you didn&apos;t check — unknown is better than a guess.</p>
        <div className="mt-1">
          {AMENITIES.map((a) => (
            <TriToggle key={a} label={AMENITY_LABELS[a]} value={d.amenities[a] ?? "unknown"} onChange={(v) => set({ amenities: { ...d.amenities, [a]: v } })} />
          ))}
        </div>
      </fieldset>
      <HoursEditor label={d.venueId ? "Bathroom hours (if different from the venue)" : "Opening hours"} value={d.hours} onChange={(h) => set({ hours: h })} />
      <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
        <StarInput label="Rate your visit" value={d.rating} onChange={(v) => set({ rating: v })} allowClear size={34} />
        <p className="text-[13px] text-ink-3 mt-1">You can add a written review afterwards.</p>
      </div>

      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <div className="flex gap-2 sticky bottom-0 bg-bg py-3 border-t border-line">
        <Button variant="secondary" size="lg" onClick={() => set({ step: 3 })} icon={<ArrowLeft className="size-4" aria-hidden />}>
          Back
        </Button>
        <Button size="lg" className="flex-1" loading={busy} disabled={checking || unresolved.length > 0} onClick={submit}>
          Save bathroom
        </Button>
      </div>
      {unresolved.length > 0 && <p className="text-[13.5px] text-ink-2 -mt-3">Confirm whether yours matches a listing above to continue.</p>}
    </section>
  );
}

function Success({ b, ratingSaved, onAnother }: { b: BathroomDetail; ratingSaved: boolean | null; onAnother: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <>
      <AppHeader />
      <main id="main" className="flex-1 w-full max-w-[560px] mx-auto px-4 py-10 text-center">
        <CheckCircle2 className="size-14 text-accent mx-auto" aria-hidden />
        <h1 ref={ref} tabIndex={-1} className="mt-3 text-[28px] font-extrabold tracking-tight outline-none">
          Added. Thanks for helping the next person.
        </h1>
        <p className="mt-2 text-ink-2">
          <strong className="text-ink">{displayName(b)}</strong> is on the map for everyone now.
        </p>
        {ratingSaved === false && (
          <Notice tone="warning" className="mt-4 text-left">
            The bathroom was saved, but your rating didn&apos;t go through. You can rate it from the listing.
          </Notice>
        )}
        <div className="mt-6 flex flex-col gap-2">
          <LinkButton href={`/b/${b.ref}`} size="lg">
            View the listing
          </LinkButton>
          {ratingSaved !== true && (
            <LinkButton href={`/b/${b.ref}/rate`} size="lg" variant="secondary" icon={<Star className="size-4" aria-hidden />}>
              Add a review
            </LinkButton>
          )}
          <Button variant="ghost" onClick={onAnother}>
            Add another bathroom
          </Button>
          <Link href={`/?b=${b.ref}`} className="text-[14px] text-accent font-semibold hover:underline mt-2">
            See it on the map
          </Link>
        </div>
      </main>
    </>
  );
}
