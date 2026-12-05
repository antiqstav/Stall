import { reviewSchema } from "@/domain/validation";
import { idFromRef } from "@/domain/text";
import { requireUser } from "@/server/auth";
import { now } from "@/server/db";
import { json, parseJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { getDetail } from "@/server/repos/bathrooms";
import { deleteReview, upsertReview } from "@/server/repos/reviews";

type Ctx = { params: Promise<{ id: string }> };

/** Latest acceptable visit date: "today" anywhere on Earth (UTC+14). */
const latestDate = () => new Date(now().getTime() + 14 * 3_600_000).toISOString().slice(0, 10);

export const PUT = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await rateLimit("review", user.id);
  const id = idFromRef((await ctx.params).id);
  const input = await parseJson(req, reviewSchema(latestDate()));
  const { review, created } = await upsertReview(user, id, input);
  const d = await getDetail(id, user);
  return json({ review, created, rating: d.rating, ratingDistribution: d.ratingDistribution }, { status: created ? 201 : 200 });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  const id = idFromRef((await ctx.params).id);
  const deleted = await deleteReview(user, id);
  const d = await getDetail(id, user);
  return json({ deleted, rating: d.rating, ratingDistribution: d.ratingDistribution });
});
