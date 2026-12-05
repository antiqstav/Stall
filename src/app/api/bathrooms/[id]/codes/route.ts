import { submitCodeSchema } from "@/domain/validation";
import { idFromRef } from "@/domain/text";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { log } from "@/server/log";
import { rateLimit } from "@/server/rateLimit";
import { submitCode } from "@/server/repos/codes";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const user = await requireUser(req);
  await rateLimit("code", user.id);
  const id = idFromRef((await ctx.params).id);
  const input = await parseJson(req, submitCodeSchema);
  const result = await submitCode(user, id, input);
  log.info("code_submitted", { bathroomId: id, outcome: result.outcome });
  return json(result, { status: result.outcome === "created" ? 201 : 200 });
});
