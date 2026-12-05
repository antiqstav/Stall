import { signInSchema } from "@/domain/validation";
import { createSession, sessionCookie, toSessionUser, verifyPassword } from "@/server/auth";
import { one } from "@/server/db";
import { AppError } from "@/server/errors";
import { json, parseJson, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";

type Row = { id: string; display_name: string; avatar_hue: number; role: "member" | "moderator"; is_demo: number; email: string | null; password_hash: string | null };

export const POST = route(async (req) => {
  rateLimit("auth", clientKey(req));
  const input = await parseJson(req, signInSchema);
  const row = one<Row>(
    "SELECT id, display_name, avatar_hue, role, is_demo, email, password_hash FROM users WHERE email = ? AND deleted_at IS NULL",
    input.email,
  );
  const ok = await verifyPassword(input.password, row?.password_hash ?? null);
  if (!row || !ok) throw new AppError(401, "invalid_credentials", "That email and password don't match.");
  const { token, expiresAt } = createSession(row.id);
  return json({ user: toSessionUser(row) }, { headers: { "Set-Cookie": sessionCookie(token, expiresAt) } });
});
