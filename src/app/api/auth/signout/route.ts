import { clearSessionCookie, destroySession, readCookie, SESSION_COOKIE, supabaseSignOut } from "@/server/auth";
import { getConfig } from "@/server/config";
import { json, route } from "@/server/http";

export const POST = route(async (req) => {
  if (getConfig().auth === "supabase") {
    // Clears the Supabase cookies on this response (the browser client also signs out).
    await supabaseSignOut(req);
    return json({ ok: true });
  }
  await destroySession(readCookie(req, SESSION_COOKIE));
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
