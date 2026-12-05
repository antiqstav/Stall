import { clearSessionCookie, destroySession, readCookie, SESSION_COOKIE } from "@/server/auth";
import { json, route } from "@/server/http";

export const POST = route(async (req) => {
  destroySession(readCookie(req, SESSION_COOKIE));
  return json({ ok: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
