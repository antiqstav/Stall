import { AMENITIES, type Amenity } from "@/domain/constants";
import { bboxDiagonal, parseBBox } from "@/domain/geo";
import { parseSort } from "@/domain/ranking";
import { createBathroomSchema } from "@/domain/validation";
import { getAuth, requireUser } from "@/server/auth";
import { badRequest } from "@/server/errors";
import { json, parseJson, route } from "@/server/http";
import { log } from "@/server/log";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { getDetail, nearby } from "@/server/repos/bathrooms";
import { createBathroom } from "@/server/repos/contribute";

const MAX_DIAGONAL_M = 60_000;

/** Bathrooms inside a map viewport. Bounded: never downloads the whole database. */
export const GET = route(async (req) => {
  await rateLimit("search", clientKey(req));
  const url = new URL(req.url);
  const bbox = parseBBox(url.searchParams.get("bbox"));
  if (!bbox) throw badRequest("A valid bbox (west,south,east,north) is required.");
  if (bboxDiagonal(bbox) > MAX_DIAGONAL_M) {
    return json({ results: [], total: 0, truncated: false, tooWide: true });
  }
  const q = url.searchParams;
  const amenities = (q.get("amenities") ?? "").split(",").filter((a): a is Amenity => (AMENITIES as readonly string[]).includes(a));
  const minRating = Number(q.get("minRating"));
  const data = await nearby(
    bbox,
    {
      openNow: q.get("openNow") === "1",
      publicAccess: q.get("public") === "1",
      noPurchase: q.get("noPurchase") === "1",
      noCode: q.get("noCode") === "1",
      recentCode: q.get("recentCode") === "1",
      minRating: Number.isFinite(minRating) && minRating > 0 ? Math.min(5, minRating) : null,
      amenities,
    },
    parseSort(q.get("sort")),
  );
  // Summaries never include code values, so a short shared cache is safe.
  return json({ ...data, tooWide: false }, { headers: { "Cache-Control": "public, max-age=10, stale-while-revalidate=30" } });
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  await rateLimit("createBathroom", user.id);
  const input = await parseJson(req, createBathroomSchema);
  const { id, replayed } = await createBathroom(user, input);
  if (!replayed) log.info("bathroom_created", { bathroomId: id });
  return json({ bathroom: await getDetail(id, (await getAuth(req)).user), replayed }, { status: replayed ? 200 : 201 });
});
