import { idFromRef } from "@/domain/text";
import { checkinSchema } from "@/domain/validation";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { checkIn } from "@/server/repos/status";

type Ctx = { params: Promise<{ id: string }> };

/** "Was it usable?" Returns the bathroom's updated live status. */
export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await rateLimit("checkin", user.id);
  const id = idFromRef((await ctx.params).id);
  const input = await parseJson(req, checkinSchema);
  return json(await checkIn(user, id, input));
});
