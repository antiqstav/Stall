import { FETCH_DEPTH, isValidTile, MIN_CELL_ZOOM, STORE_ZOOM } from "@/domain/needZones";
import { badRequest } from "@/server/errors";
import { json, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { needTile } from "@/server/repos/needs";

type Ctx = { params: Promise<{ z: string; x: string; y: string }> };

/**
 * Need zones in one map tile. The same for everyone and free of personal data,
 * so the CDN caches it: the database sees about one read per tile per 10 minutes.
 */
export const GET = route<Ctx>(async (req, ctx) => {
  const p = await ctx.params;
  const [z, x, y] = [p.z, p.x, p.y].map((s) => (/^\d{1,7}$/.test(s) ? Number(s) : NaN));
  if (!isValidTile(z, x, y) || z < MIN_CELL_ZOOM - FETCH_DEPTH || z > STORE_ZOOM - FETCH_DEPTH) throw badRequest("Unknown tile.");
  await rateLimit("search", clientKey(req));
  return json(await needTile(z, x, y), {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" },
  });
});
