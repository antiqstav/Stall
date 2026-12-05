import { editBathroomSchema } from "@/domain/validation";
import { idFromRef } from "@/domain/text";
import { getAuth, requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { getDetail } from "@/server/repos/bathrooms";
import { editBathroom } from "@/server/repos/contribute";

type Ctx = { params: Promise<{ id: string }> };

/** Detail includes the current code when the policy allows; never cached. */
export const GET = route<Ctx>(async (req, ctx) => {
  const id = idFromRef((await ctx.params).id);
  return json(await getDetail(id, (await getAuth(req)).user));
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await rateLimit("edit", user.id);
  const id = idFromRef((await ctx.params).id);
  const input = await parseJson(req, editBathroomSchema);
  const result = await editBathroom(user, id, input);
  return json({ ...result, bathroom: await getDetail(id, user) });
});
