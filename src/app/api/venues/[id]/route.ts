import { idFromRef } from "@/domain/text";
import { json, route } from "@/server/http";
import { getVenue } from "@/server/repos/bathrooms";

type Ctx = { params: Promise<{ id: string }> };

/** A venue and every bathroom listed there, lowest floor first. Never includes codes. */
export const GET = route<Ctx>(async (_req, ctx) => {
  return json(await getVenue(idFromRef((await ctx.params).id)));
});
