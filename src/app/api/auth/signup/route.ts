import { signUpSchema } from "@/domain/validation";
import { createSession, createUser, hashPassword, sessionCookie, toSessionUser } from "@/server/auth";
import { one } from "@/server/db";
import { conflict } from "@/server/errors";
import { json, parseJson, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";

export const POST = route(async (req) => {
  rateLimit("auth", clientKey(req));
  const input = await parseJson(req, signUpSchema);
  if (one("SELECT 1 FROM users WHERE email = ?", input.email)) {
    throw conflict("email_taken", "An account with that email already exists. Try signing in.");
  }
  const id = createUser({ email: input.email, passwordHash: await hashPassword(input.password), displayName: input.displayName });
  const { token, expiresAt } = createSession(id);
  const user = toSessionUser(one("SELECT id, display_name, avatar_hue, role, is_demo, email FROM users WHERE id = ?", id)!);
  return json({ user }, { status: 201, headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
