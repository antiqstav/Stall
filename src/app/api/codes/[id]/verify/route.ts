import { verifyCodeSchema } from "@/domain/validation";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { verifyCode } from "@/server/repos/codes";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await rateLimit("verify", user.id);
  const { id } = await ctx.params;
  const input = await parseJson(req, verifyCodeSchema);
  return json(await verifyCode(user, id, input.outcome, input.reason ?? null));
});
