import { duplicateCheckSchema } from "@/domain/validation";
import { json, parseJson, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { findDuplicates } from "@/server/repos/contribute";

export const POST = route(async (req) => {
  await rateLimit("search", clientKey(req));
  const input = await parseJson(req, duplicateCheckSchema);
  return json({ candidates: await findDuplicates(input) });
});
