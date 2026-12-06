"use client";
import { VerifiedMark } from "@/ui/VerifiedMark";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Flag,
  Layers,
  MapPin,
  Navigation,
  Pencil,
  Share2,
  Star,
  X,
  CircleDashed,
  XCircle,
  ExternalLink,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLatest } from "@/lib/useLatest";
import { AMENITIES, AMENITY_LABELS, CATEGORY_LABELS } from "@/domain/constants";
import { listingFreshnessLabel, relativeDays } from "@/domain/freshness";
import { currentDayIn, DAY_LABELS, DAYS, formatIntervals, type WeeklyHours } from "@/domain/hours";
import { DEFAULT_POLICY } from "@/domain/policy";
import type { BathroomDetail } from "@/domain/types";
import { api, ApiError, newRequestId } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { Badge, SampleBadge } from "@/ui/Badge";
import { Button, IconButton, LinkButton } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { useToast } from "@/ui/Toast";
import { cx } from "@/ui/cx";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { DistanceText, type DistanceInfo } from "../discovery/ResultCard";
import { CodeCard } from "./CodeCard";
import { hasIndoor, indoorLine } from "@/domain/indoor";
import { isOutOfService } from "@/domain/liveStatus";
import { accessLabel, appleMapsUrl, codeLabel, directionsUrl, displayName, liveLabel, openLabel, osmUrl } from "./labels";
import { LiveStatusCard, wentKey } from "./LiveStatusCard";
import { UsualTimesCard } from "./UsualTimesCard";
import { ReportDialog } from "./ReportDialog";
import { ReviewsSection } from "./ReviewsSection";
import { useBathroom } from "./useBathroom";

export function BathroomDetailView({
  bathroomRef,
  variant,
  onClose,
  distance,
}: {
  bathroomRef: string;
  variant: "page" | "panel";
  onClose?: () => void;
  distance?: DistanceInfo;
}) {
  const { data: b, error, loading, reload, setData } = useBathroom(bathroomRef);

  if (error)
    return (
      <div className="p-5">
        {onClose && <PanelBar onClose={onClose} />}
        <Notice tone={error.status === 404 ? "info" : "danger"} title={error.status === 404 ? "Bathroom not found" : "Couldn't load this bathroom"} role="alert">
          {error.status === 404 ? "It may have been removed or merged into another listing." : error.message}
          <div className="mt-3 flex gap-2">
            {error.status !== 404 && (
              <Button size="sm" onClick={reload}>
                Try again
              </Button>
            )}
            <LinkButton href="/" size="sm" variant="secondary">
              Back to map
            </LinkButton>
          </div>
        </Notice>
      </div>
    );
  if (!b || (loading && b.ref.split("-")[0] !== bathroomRef.split("-")[0])) return <DetailSkeleton onClose={onClose} />;
  return <Detail b={b} variant={variant} onClose={onClose} distance={distance ?? null} reload={reload} setData={setData} />;
}

function PanelBar({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex justify-between items-center mb-2">
      <Button variant="ghost" size="sm" onClick={onClose} icon={<ArrowLeft className="size-4" aria-hidden />}>
        All results
      </Button>
    </div>
  );
}

function DetailSkeleton({ onClose }: { onClose?: () => void }) {
  return (
    <div className="p-5 space-y-4" aria-busy="true" aria-label="Loading bathroom details">
      {onClose && <PanelBar onClose={onClose} />}
      <div className="skeleton h-7 w-3/4" />
      <div className="skeleton h-4 w-1/2" />
      <div className="flex gap-2">
        <div className="skeleton h-6 w-24 rounded-full" />
        <div className="skeleton h-6 w-20 rounded-full" />
      </div>
      <div className="skeleton h-12 w-full rounded-[12px]" />
      <div className="skeleton h-40 w-full rounded-[16px]" />
      <div className="skeleton h-24 w-full rounded-[16px]" />
    </div>
  );
}

function Detail({
  b,
  variant,
  onClose,
  distance,
  reload,
  setData,
}: {
  b: BathroomDetail;
  variant: "page" | "panel";
  onClose?: () => void;
  distance: DistanceInfo;
  reload: () => void;
  setData: (d: BathroomDetail) => void;
}) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const open = openLabel(b);
  const live = liveLabel(b.live);
  const access = accessLabel(b);
  const code = codeLabel(b);
  const listingFresh = listingFreshnessLabel(b.detailsConfirmedAt, DEFAULT_POLICY.listingStaleDays);
  const address = [b.venue.addressLine, b.venue.locality, b.venue.region].filter(Boolean).join(", ");
  const H = variant === "page" ? "h1" : "h2";

  // Live status changes minute to minute: refresh while the page is in view.
  const reloadRef = useLatest(reload);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") reloadRef.current();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [reloadRef]);

  function wentForDirections() {
    try {
      sessionStorage.setItem(wentKey(b.id), String(Date.now()));
    } catch {
      /* ignore */
    }
  }

  async function toggleSave() {
    setSaving(true);
    const next = !b.viewer.saved;
    try {
      await withAuth(() => api(`/api/bathrooms/${b.id}/save`, { method: next ? "PUT" : "DELETE" }), "Sign in to save bathrooms to your account.");
      setData({ ...b, viewer: { ...b.viewer, saved: next, signedIn: true } });
      toast(next ? "Saved to your bathrooms." : "Removed from saved.");
    } catch (err) {
      if (!(err instanceof AuthCancelled)) toast(err instanceof ApiError ? err.message : "Couldn't update saved bathrooms.", "error");
    } finally {
      setSaving(false);
    }
  }

  async function share() {
    // Share text never includes the access code.
    const url = `${window.location.origin}/b/${b.ref}`;
    const title = `${displayName(b)} on Stall`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast("Link copied.");
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") toast("Couldn't share. Copy the address bar link instead.", "error");
    }
  }

  async function confirmDetails() {
    setConfirming(true);
    try {
      await withAuth(
        () => api(`/api/bathrooms/${b.id}`, { method: "PATCH", body: { clientRequestId: newRequestId(), changes: { confirmDetails: true } } }),
        "Sign in to confirm listing details.",
      );
      toast("Thanks — listing details marked as confirmed today. (This doesn't affect the code's status.)");
      reload();
    } catch (err) {
      if (!(err instanceof AuthCancelled)) toast(err instanceof ApiError ? err.message : "Couldn't save.", "error");
    } finally {
      setConfirming(false);
    }
  }

  return (
    <article className={cx("fade-in", variant === "panel" ? "p-4 sm:p-5" : "")}>
      {onClose && (
        <div className="flex items-center justify-between mb-1 -mt-1">
          <Button variant="ghost" size="sm" onClick={onClose} icon={<ArrowLeft className="size-4" aria-hidden />}>
            All results
          </Button>
          <div className="flex items-center gap-1">
            <Link href={`/b/${b.ref}`} className="text-[13.5px] font-semibold text-accent px-2 py-2 hover:underline inline-flex items-center gap-1">
              Full page <ExternalLink className="size-3.5" aria-hidden />
            </Link>
            <IconButton label="Close details" size="sm" onClick={onClose}>
              <X className="size-4.5" />
            </IconButton>
          </div>
        </div>
      )}

      {/* 1. Identity, distance, rating, access */}
      <header>
        <div className="flex items-center gap-2 text-[13px] text-ink-3 mb-1">
          <span>{CATEGORY_LABELS[b.category]}</span>
          {b.isSample && <SampleBadge />}
        </div>
        <H className="text-[26px] sm:text-[28px] font-extrabold tracking-tight leading-[1.15] text-ink break-words">{b.name}</H>
        {b.label && <p className="text-[17px] font-semibold text-ink-2 mt-0.5 break-words">{b.label}</p>}
        <p className="mt-1.5 text-[14.5px] text-ink-2 flex flex-wrap gap-x-2 gap-y-0.5">
          {address ? <span>{address}</span> : <span className="text-ink-3">No street address</span>}
          {distance && (
            <>
              <span aria-hidden>·</span>
              <DistanceText d={distance} />
            </>
          )}
        </p>
        <div className="mt-2.5 flex items-center gap-2 text-[14.5px]">
          {b.rating.count ? (
            <a href="#reviews-h" className="inline-flex items-center gap-1 font-semibold text-ink hover:underline">
              <Star className="size-4 text-[#c98a00]" fill="currentColor" aria-hidden />
              <span className="tabular">{b.rating.average!.toFixed(1)}</span>
              <span className="font-normal text-ink-3">
                · {b.rating.count} rating{b.rating.count === 1 ? "" : "s"}
              </span>
            </a>
          ) : (
            <span className="text-ink-3">No ratings yet</span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {live && (
            <a href="#live" className="rounded-full">
              <Badge tone={live.tone} icon={live.icon}>
                {live.text}
              </Badge>
            </a>
          )}
          <Badge tone={open.tone} icon={<Clock className="size-3.5" aria-hidden />}>
            {open.text}
          </Badge>
          <Badge tone={access.tone} icon={access.icon}>
            {access.text}
          </Badge>
          <Badge tone={code.tone} icon={code.icon}>
            {code.text}
          </Badge>
          {b.purchaseRequired === "yes" && <Badge tone="neutral">Purchase required</Badge>}
          {b.purchaseRequired === "no" && <Badge tone="good">No purchase needed</Badge>}
          {b.fee.status === "paid" && <Badge tone="neutral">Fee {b.fee.amountMinor != null && b.fee.currency ? formatMoney(b.fee.amountMinor, b.fee.currency) : "(amount unknown)"}</Badge>}
        </div>
      </header>

      <StatusBanners b={b} />

      {/* 2. Directions + actions */}
      <div className="mt-4 grid grid-cols-[1fr_auto_auto_auto] gap-2">
        <a href={directionsUrl(b.lat, b.lng)} onClick={wentForDirections} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 h-12 rounded-[var(--radius-md)] bg-accent text-white font-semibold hover:bg-accent-hover shadow-sm">
          <Navigation className="size-4.5" aria-hidden />
          Directions
          <span className="sr-only">(opens Google Maps in a new tab)</span>
        </a>
        <IconButton variant="surface" label={b.viewer.saved ? "Remove from saved" : "Save bathroom"} onClick={toggleSave} disabled={saving} aria-pressed={b.viewer.saved} className="size-12 rounded-[var(--radius-md)]">
          {b.viewer.saved ? <BookmarkCheck className="size-5 text-accent" /> : <Bookmark className="size-5" />}
        </IconButton>
        <IconButton variant="surface" label="Share link" onClick={share} className="size-12 rounded-[var(--radius-md)]">
          <Share2 className="size-5" />
        </IconButton>
        <LinkButton href={`/b/${b.ref}/rate`} variant="secondary" className="h-12" icon={<Star className="size-4" aria-hidden />}>
          Rate
        </LinkButton>
      </div>
      <p className="mt-1.5 text-[12.5px] text-ink-3">
        Also open in{" "}
        <a className="underline underline-offset-2" href={appleMapsUrl(b.lat, b.lng, b.name)} target="_blank" rel="noopener noreferrer">
          Apple Maps
        </a>{" "}
        or{" "}
        <a className="underline underline-offset-2" href={osmUrl(b.lat, b.lng)} target="_blank" rel="noopener noreferrer">
          OpenStreetMap
        </a>
        .
      </p>

      <div className="mt-5 space-y-5">
        <LiveStatusCard b={b} setData={setData} />
        {b.usualTimes && <UsualTimesCard u={b.usualTimes} />}
        <CodeCard b={b} onChanged={reload} />

        {/* 3. Finding it */}
        <FindingIt b={b} />

        {/* 4. Amenities and hours */}
        <Amenities b={b} />
        <Hours b={b} />
        <FeeDetails b={b} />

        {/* 5. Reviews, freshness and contribution actions */}
        <ReviewsSection b={b} onChanged={reload} />

        {b.siblings.length > 0 && (
          <section aria-labelledby="sib-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
            <h2 id="sib-h" className="font-bold text-ink">
              Other bathrooms at {b.name}
            </h2>
            <ul className="mt-2 divide-y divide-line">
              {b.siblings.map((s) => {
                const where = indoorLine(s.floor, s.zone);
                return (
                  <li key={s.id}>
                    <Link href={`/b/${s.ref}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline">
                      <span>
                        <span className="block text-[15px] font-semibold text-accent">{s.label ?? "Unlabeled bathroom"}</span>
                        {where && <span className="block text-[13px] text-ink-3">{where}</span>}
                      </span>
                      <span aria-hidden className="text-accent">→</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Link href={`/v/${b.venueRef}`} className="mt-1 inline-flex items-center gap-1 text-[14px] font-semibold text-accent hover:underline">
              <Layers className="size-4" aria-hidden /> All {b.siblings.length + 1} by floor
            </Link>
          </section>
        )}

        <section aria-labelledby="fresh-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <h2 id="fresh-h" className="font-bold text-ink">
            Listing info
          </h2>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
            <dt className="text-ink-3">Added</dt>
            <dd className="text-ink">
              {formatDate(b.createdAt)}
              {b.createdBy && (
                <>
                  {" "}by {b.createdBy.displayName}
                  {b.createdBy.verified && <VerifiedMark size={14} className="ml-1 align-[-2px]" />}
                </>
              )}
            </dd>
            <dt className="text-ink-3">Details confirmed</dt>
            <dd className={cx(listingFresh.stale ? "text-warn font-medium" : "text-ink")}>
              {relativeDays(b.detailsConfirmedAt)}
              {listingFresh.stale && " · may be out of date"}
            </dd>
            {b.currentCode && (
              <>
                <dt className="text-ink-3">Code last worked</dt>
                <dd className="text-ink">{relativeDays(b.currentCode.lastWorkedAt)}</dd>
              </>
            )}
            <dt className="text-ink-3">Coordinates</dt>
            <dd className="text-ink tabular">
              {b.lat.toFixed(5)}, {b.lng.toFixed(5)}
            </dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={confirmDetails} loading={confirming} icon={<CheckCircle2 className="size-4" aria-hidden />}>
              Details still accurate
            </Button>
            <LinkButton href={`/b/${b.ref}/edit`} variant="secondary" size="sm" icon={<Pencil className="size-4" aria-hidden />}>
              Suggest an edit
            </LinkButton>
            <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)} icon={<Flag className="size-4" aria-hidden />}>
              Report closure or problem
            </Button>
          </div>
        </section>
      </div>
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} targetType="bathroom" targetId={b.id} onReported={reload} />
    </article>
  );
}

function FindingIt({ b }: { b: BathroomDetail }) {
  const where = indoorLine(b.indoor.floor, b.indoor.zone);
  if (!hasIndoor(b.indoor) && !b.findingInstructions && !b.label) return null;
  return (
    <section aria-labelledby="find-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <h2 id="find-h" className="flex items-center gap-2 font-bold text-ink">
        <MapPin className="size-5 text-ink-2" aria-hidden /> Finding it
      </h2>
      {b.label && <p className="mt-1 font-semibold text-ink">{b.label}</p>}
      {(where || b.indoor.entrance) && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14.5px]">
          {b.indoor.floor && (
            <>
              <dt className="text-ink-3">Floor</dt>
              <dd className="font-semibold text-ink break-words">{b.indoor.floor}</dd>
            </>
          )}
          {b.indoor.zone && (
            <>
              <dt className="text-ink-3">Area</dt>
              <dd className="font-semibold text-ink break-words">{b.indoor.zone}</dd>
            </>
          )}
          {b.indoor.entrance && (
            <>
              <dt className="text-ink-3">Entrance</dt>
              <dd className="font-semibold text-ink break-words">{b.indoor.entrance}</dd>
            </>
          )}
        </dl>
      )}
      {b.indoor.steps.length > 0 && (
        <ol className="mt-3 space-y-2" aria-label="Steps from the entrance">
          {b.indoor.steps.map((step, i) => (
            <li key={i} className="flex gap-2.5 text-[15px] text-ink">
              <span className="grid place-items-center size-6 shrink-0 rounded-full bg-accent-soft text-accent-ink text-[13px] font-bold tabular" aria-hidden>
                {i + 1}
              </span>
              <span className="pt-0.5 break-words">{step}</span>
            </li>
          ))}
        </ol>
      )}
      {b.findingInstructions && <p className="mt-3 text-[15px] text-ink whitespace-pre-line break-words">{b.findingInstructions}</p>}
      {!hasIndoor(b.indoor) && !b.findingInstructions && <p className="mt-1 text-[14px] text-ink-3">No directions inside the venue yet.</p>}
      {!b.indoor.steps.length && b.listingStatus !== "merged" && (
        <Link href={`/b/${b.ref}/edit`} className="mt-2 inline-block text-[13.5px] font-semibold text-accent hover:underline">
          {hasIndoor(b.indoor) || b.findingInstructions ? "Add step-by-step directions" : "Add directions inside"}
        </Link>
      )}
    </section>
  );
}

function StatusBanners({ b }: { b: BathroomDetail }) {
  const items: React.ReactNode[] = [];
  const live = liveLabel(b.live);
  if (isOutOfService(b.live) && live)
    items.push(
      <Notice key="live" tone={live.tone === "danger" ? "danger" : "warning"} title={`${live.text.split(" · ")[0]} right now`}>
        {live.detail} Check before you go, or pick another place nearby.
      </Notice>,
    );
  if (b.listingStatus === "merged" && b.mergedIntoRef)
    items.push(
      <Notice key="m" tone="info" title="This listing was merged">
        It duplicated another listing. <Link className="underline font-semibold" href={`/b/${b.mergedIntoRef}`}>Go to the current listing</Link>
      </Notice>,
    );
  if (b.listingStatus === "permanently_closed")
    items.push(
      <Notice key="pc" tone="danger" title="Permanently closed">
        {b.statusNote ?? "A moderator marked this bathroom as permanently closed."}
      </Notice>,
    );
  if (b.listingStatus === "temporarily_unavailable")
    items.push(
      <Notice key="tu" tone="warning" title="Temporarily unavailable">
        {b.statusNote ?? "A moderator marked this bathroom as temporarily unavailable."}
      </Notice>,
    );
  if (b.listingStatus === "removed") items.push(<Notice key="rm" tone="danger" title="Removed by a moderator (visible to moderators only)" />);
  if (b.openClosureReports > 0)
    items.push(
      <Notice key="cr" tone="warning" title={`${b.openClosureReports} recent report${b.openClosureReports > 1 ? "s" : ""} that it may be closed`}>
        Not yet reviewed by a moderator. Check before you go.
      </Notice>,
    );
  if (b.recentObservations.closedReports > 0)
    items.push(
      <Notice key="rc" tone="warning">
        {b.recentObservations.closedReports} visitor{b.recentObservations.closedReports > 1 ? "s" : ""} in the last 30 days said it was temporarily closed when they visited.
      </Notice>,
    );
  if (!items.length) return null;
  return <div className="mt-4 space-y-2">{items}</div>;
}

function Amenities({ b }: { b: BathroomDetail }) {
  return (
    <section aria-labelledby="amen-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <h2 id="amen-h" className="font-bold text-ink">
        Features
      </h2>
      <p className="text-[13px] text-ink-3 mt-0.5">Reported by the community — not a professional accessibility audit.</p>
      <ul className="mt-3 grid sm:grid-cols-2 gap-x-4 gap-y-2">
        {AMENITIES.map((a) => {
          const s = b.amenities[a];
          return (
            <li key={a} className="flex items-start gap-2 text-[14.5px]">
              {s.value === "yes" ? (
                <CheckCircle2 className="size-4.5 text-accent mt-0.5 shrink-0" aria-hidden />
              ) : s.value === "no" ? (
                <XCircle className="size-4.5 text-ink-3 mt-0.5 shrink-0" aria-hidden />
              ) : (
                <CircleDashed className="size-4.5 text-line-strong mt-0.5 shrink-0" aria-hidden />
              )}
              <span className={cx(s.value === "unknown" && "text-ink-3")}>
                {AMENITY_LABELS[a]}:{" "}
                <strong className="font-semibold">{s.value === "yes" ? "Yes" : s.value === "no" ? "No" : "Unknown"}</strong>
                {s.value !== "unknown" && (
                  <span className="block text-[12.5px] text-ink-3">
                    {s.conflicting > 0 ? "Mixed reports" : `Reported by ${s.supporting}`}
                    {s.updatedAt && ` · ${relativeDays(s.updatedAt)}`}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HoursTable({ hours, tz }: { hours: WeeklyHours; tz: string }) {
  const today = currentDayIn(tz);
  return (
    <table className="mt-2 w-full text-[14.5px]">
      <tbody>
        {DAYS.map((d) => (
          <tr key={d} className={cx(d === today && "font-bold")}>
            <th scope="row" className="text-left font-normal py-0.5 pr-4 text-ink-2 w-28">
              {DAY_LABELS[d]}
              {d === today && <span className="sr-only"> (today)</span>}
            </th>
            <td className="py-0.5 text-ink tabular">{formatIntervals(hours[d])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Hours({ b }: { b: BathroomDetail }) {
  return (
    <section aria-labelledby="hours-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <h2 id="hours-h" className="flex items-center gap-2 font-bold text-ink">
        <Clock className="size-5 text-ink-2" aria-hidden /> Hours
      </h2>
      {b.bathroomHours && (
        <>
          <h3 className="mt-2 text-[14px] font-semibold text-ink">Bathroom hours</h3>
          <HoursTable hours={b.bathroomHours} tz={b.timezone} />
        </>
      )}
      {b.venue.hours ? (
        <>
          <h3 className="mt-3 text-[14px] font-semibold text-ink">Venue hours</h3>
          <HoursTable hours={b.venue.hours} tz={b.timezone} />
        </>
      ) : (
        !b.bathroomHours && <p className="mt-1 text-[14.5px] text-ink-2">Hours haven&apos;t been added yet.</p>
      )}
      {(b.venue.hours || b.bathroomHours) && (
        <p className="mt-2 text-[12.5px] text-ink-3">
          Times are local to the venue ({b.timezone.replace(/_/g, " ")}). Holiday hours may differ.
          {b.venue.hoursUpdatedAt && ` Updated ${relativeDays(b.venue.hoursUpdatedAt)}.`}
        </p>
      )}
    </section>
  );
}

function FeeDetails({ b }: { b: BathroomDetail }) {
  const purchase = { yes: "A purchase is required", no: "No purchase required", unknown: "Unknown whether a purchase is required" }[b.purchaseRequired];
  const fee =
    b.fee.status === "free"
      ? "Free to use"
      : b.fee.status === "paid"
        ? `Fee: ${b.fee.amountMinor != null && b.fee.currency ? formatMoney(b.fee.amountMinor, b.fee.currency) : "amount not reported"}`
        : "Unknown whether there's a fee";
  return (
    <section aria-labelledby="fee-h" className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <h2 id="fee-h" className="font-bold text-ink">
        Cost & conditions
      </h2>
      <ul className="mt-1.5 text-[14.5px] text-ink space-y-1">
        <li>{fee}</li>
        {b.fee.note && <li className="text-[13px] text-ink-3">Source: {b.fee.note}</li>}
        <li>{purchase}</li>
      </ul>
    </section>
  );
}
