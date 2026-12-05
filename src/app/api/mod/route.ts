import { moderationActionSchema } from "@/domain/validation";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { moderate, queue } from "@/server/repos/moderation";

export const GET = route(async (req) => json(await queue(await requireUser(req))));

export const POST = route(async (req) => {
  const user = await requireUser(req);
  const input = await parseJson(req, moderationActionSchema);
  return json(await moderate(user, input));
});
