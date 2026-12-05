import { idFromRef } from "@/domain/text";
import { getAuth } from "@/server/auth";
import { json, route } from "@/server/http";
import { listReviews, requireRow } from "@/server/repos/bathrooms";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, ctx) => {
  const id = idFromRef((await ctx.params).id);
  await requireRow(id);
  const cursor = new URL(req.url).searchParams.get("cursor");
  return json(await listReviews(id, (await getAuth(req)).user?.id ?? null, cursor));
});
