import { clearSessionCookie } from "@/server/auth";
import { getConfig } from "@/server/config";
import { forbidden } from "@/server/errors";
import { json, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { resetDemoData } from "@/server/seed";

export const POST = route(async (req) => {
  if (getConfig().mode !== "demo") throw forbidden("Reset is only available in demo mode.");
  await rateLimit("demoReset", clientKey(req));
  await resetDemoData();
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
