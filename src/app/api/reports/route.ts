import { reportSchema } from "@/domain/validation";
import { requireUser } from "@/server/auth";
import { json, parseJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { createReport } from "@/server/repos/reports";

export const POST = route(async (req) => {
  const user = await requireUser(req);
  await rateLimit("report", user.id);
  const input = await parseJson(req, reportSchema);
  return json(await createReport(user, input), { status: 201 });
});
