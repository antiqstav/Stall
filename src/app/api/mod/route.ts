import { moderationActionSchema } from "@/domain/validation";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { moderate, queue } from "@/server/repos/moderation";

export const GET = route(async (req) => json(queue(requireUser(req))));

export const POST = route(async (req) => {
  const user = requireUser(req);
  const input = await parseJson(req, moderationActionSchema);
  return json(moderate(user, input));
});
