"use client";
import { VerifiedMark } from "@/ui/VerifiedMark";
import Link from "next/link";
import { Flag, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { sampleSizeNote } from "@/domain/ranking";
import type { BathroomDetail, ReviewDTO } from "@/domain/types";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Avatar } from "@/ui/Avatar";
import { SampleBadge } from "@/ui/Badge";
import { Button, LinkButton } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Notice } from "@/ui/Notice";
import { CleanMeter } from "@/ui/Cleanliness";
import { Stars } from "@/ui/Stars";
import { useToast } from "@/ui/Toast";
import { AuthCancelled, useAuth } from "../auth/AuthProvider";
import { ReportDialog } from "./ReportDialog";

export function ReviewsSection({ b, onChanged }: { b: BathroomDetail; onChanged: () => void }) {
  const [more, setMore] = useState<ReviewDTO[]>([]);
  const [cursor, setCursor] = useState(b.reviewsNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const total = b.rating.count;
  const max = Math.max(1, ...b.ratingDistribution);
  const reviews = [...b.reviews, ...more].filter((r) => !r.isMine);
  const my = b.viewer.myReview;
  const rateHref = `/b/${b.ref}/rate`;

  async function loadMore() {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(false);
    try {
      const r = await api<{ reviews: ReviewDTO[]; nextCursor: string | null }>(`/api/bathrooms/${b.id}/reviews?cursor=${encodeURIComponent(cursor)}`);
      setMore((m) => [...m, ...r.reviews]);
      setCursor(r.nextCursor);
    } catch {
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-labelledby="reviews-h" className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h2 id="reviews-h" className="text-lg font-bold text-ink">
          Ratings & reviews
        </h2>
        {!my && (
          <LinkButton href={rateHref} variant="secondary" size="sm">
            Rate your visit
          </LinkButton>
        )}
      </div>

      {total === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-dashed border-line-strong bg-surface p-5 text-center">
          <p className="font-semibold text-ink">No ratings yet</p>
          <p className="text-[14px] text-ink-2 mt-1">Been here? Your rating helps the next person decide.</p>
          <LinkButton href={rateHref} className="mt-3">
            Be the first to rate
          </LinkButton>
        </div>
      ) : (
        <div className="grid grid-cols-[auto_1fr] gap-5 items-center rounded-[var(--radius-lg)] border border-line bg-surface p-4">
          <div className="text-center">
            <p className="text-[40px] font-extrabold leading-none tabular text-ink">{b.rating.average!.toFixed(1)}</p>
            <Stars value={b.rating.average!} className="mt-1.5" />
            <p className="text-[12.5px] text-ink-3 mt-1 max-w-28">{sampleSizeNote(total)}</p>
          </div>
          <div>
            <ul className="space-y-1" aria-label="Rating distribution">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = b.ratingDistribution[s - 1];
                return (
                  <li key={s} className="flex items-center gap-2 text-[13px] text-ink-2">
                    <span className="w-3 tabular" aria-hidden>
                      {s}
                    </span>
                    <span className="flex-1 h-2 rounded-full bg-surface-2 overflow-hidden" aria-hidden>
                      <span className="block h-full bg-[#c98a00] rounded-full" style={{ width: `${(n / max) * 100}%` }} />
                    </span>
                    <span className="w-5 text-right tabular" aria-hidden>
                      {n}
                    </span>
                    <span className="sr-only">
                      {s} stars: {n} rating{n === 1 ? "" : "s"}
                    </span>
                  </li>
                );
              })}
            </ul>
            {b.rating.cleanlinessAverage != null && (
              <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-3">
                <CleanMeter score={b.rating.cleanlinessAverage} count={b.rating.cleanlinessCount} size="md" />
                <span aria-hidden>· {b.rating.cleanlinessCount} rating{b.rating.cleanlinessCount === 1 ? "" : "s"}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {my && <MyReview b={b} review={my} onChanged={onChanged} />}

      <ul className="space-y-3">
        {reviews.map((r) => (
          <li key={r.id}>
            <ReviewItem r={r} onChanged={onChanged} />
          </li>
        ))}
      </ul>
      {cursor && (
        <div>
          <Button variant="secondary" onClick={loadMore} loading={loadingMore} className="w-full">
            Show more reviews
          </Button>
          {moreError && <p className="text-sm text-danger mt-2">Couldn&apos;t load more reviews. Try again.</p>}
        </div>
      )}
      <p className="text-[12.5px] text-ink-3">
        Reviews describe visits people report themselves; visits aren&apos;t verified by location.{" "}
        <Link href="/guidelines" className="underline underline-offset-2">
          Community guidelines
        </Link>
      </p>
    </section>
  );
}

function ReviewBody({ r }: { r: ReviewDTO }) {
  const obs: string[] = [];
  if (r.observations.soap) obs.push(r.observations.soap === "yes" ? "Soap available" : "No soap");
  if (r.observations.toiletPaper) obs.push(r.observations.toiletPaper === "yes" ? "Toilet paper available" : "No toilet paper");
  if (r.observations.temporarilyClosed) obs.push("Was temporarily closed");
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <Stars value={r.overall} />
        {r.cleanliness != null && <CleanMeter score={r.cleanliness} />}
      </div>
      {/* Rendered as text: React escapes user content. */}
      {r.body && <p className="mt-1.5 text-[15px] text-ink whitespace-pre-line break-words">{r.body}</p>}
      {obs.length > 0 && <p className="mt-1.5 text-[13px] text-ink-2">{obs.join(" · ")}</p>}
    </>
  );
}

function ReviewItem({ r, onChanged }: { r: ReviewDTO; onChanged: () => void }) {
  const [report, setReport] = useState(false);
  return (
    <article className="rounded-[var(--radius-lg)] border border-line bg-surface p-4">
      <header className="flex items-center gap-2.5 mb-2">
        <Avatar name={r.author.displayName} hue={r.author.avatarHue} size={32} />
        <div className="flex-1 min-w-0">
          <p className="text-[14.5px] font-semibold text-ink truncate flex items-center gap-1.5">
            <span className="truncate">{r.author.displayName}</span>
            {r.author.verified && <VerifiedMark size={15} />}
            {r.isSample && <SampleBadge />}
          </p>
          <p className="text-[12.5px] text-ink-3">
            Visited {formatDate(r.visitDate)}
            {r.updatedAt !== r.createdAt && <> · edited</>}
          </p>
        </div>
        <button className="size-9 grid place-items-center rounded-full text-ink-3 hover:bg-surface-2" aria-label={`Report review by ${r.author.displayName}`} onClick={() => setReport(true)}>
          <Flag className="size-4" />
        </button>
      </header>
      <ReviewBody r={r} />
      <ReportDialog open={report} onClose={() => setReport(false)} targetType="review" targetId={r.id} onReported={onChanged} />
    </article>
  );
}

function MyReview({ b, review, onChanged }: { b: BathroomDetail; review: ReviewDTO; onChanged: () => void }) {
  const { withAuth } = useAuth();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await withAuth(() => api(`/api/bathrooms/${b.id}/review`, { method: "DELETE" }));
      toast("Your review was deleted.");
      setConfirm(false);
      onChanged();
    } catch (err) {
      if (!(err instanceof AuthCancelled)) toast(err instanceof ApiError ? err.message : "Couldn't delete.", "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="rounded-[var(--radius-lg)] border-2 border-accent/40 bg-accent-soft/40 p-4">
      <header className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[14px] font-bold text-accent-ink">Your review · visited {formatDate(review.visitDate)}</p>
        <div className="flex gap-1">
          <LinkButton href={`/b/${b.ref}/rate`} variant="ghost" size="sm" icon={<Pencil className="size-3.5" aria-hidden />}>
            Edit
          </LinkButton>
          <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} icon={<Trash2 className="size-3.5" aria-hidden />}>
            Delete
          </Button>
        </div>
      </header>
      {review.moderationState !== "visible" && (
        <Notice tone="warning" className="mb-2">
          {review.moderationState === "removed"
            ? "A moderator removed this review, so it isn't shown publicly or counted."
            : "This review is hidden while a moderator looks at a report about it."}
        </Notice>
      )}
      <ReviewBody r={review} />
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete your review?"
        description="Your rating will be removed and the average updated. This can't be undone."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              Delete review
            </Button>
          </>
        }
      >
        <span />
      </Dialog>
    </article>
  );
}
