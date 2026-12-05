import { z } from "zod";
import { createSession, sessionCookie, toSessionUser } from "@/server/auth";
import { getConfig } from "@/server/config";
import { one } from "@/server/db";
import { forbidden } from "@/server/errors";
import { json, parseJson, route } from "@/server/http";
import { DEMO_PERSONAS } from "@/server/seed";

/**
 * DEMO ONLY: one-tap sign-in as a shared demo persona. This is not secure
 * authentication and is disabled outside demo mode.
 */
export const POST = route(async (req) => {
  if (getConfig().mode !== "demo") throw forbidden("Demo sign-in is only available in demo mode.");
  const { persona } = await parseJson(req, z.object({ persona: z.enum(["member", "moderator"]) }));
  const id = DEMO_PERSONAS[persona].id;
  const row = await one<Parameters<typeof toSessionUser>[0]>("SELECT id, display_name, avatar_hue, role, is_demo, email FROM users WHERE id = ?", id);
  if (!row) throw forbidden("Demo data is missing. Reset the demo to restore it.");
  const { token, expiresAt } = await createSession(id);
  return json({ user: toSessionUser(row) }, { headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
