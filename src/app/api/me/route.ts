import { profileSchema } from "@/domain/validation";
import type { MeResponse } from "@/domain/types";
import { clearSessionCookie, deleteAuthIdentity, getAuth, requireUser, supabaseSignOut } from "@/server/auth";
import { getConfig } from "@/server/config";
import { getGeocoder } from "@/server/geocode";
import { json, parseJson, route } from "@/server/http";
import { badRequest } from "@/server/errors";
import { deleteAccount, updateProfile } from "@/server/repos/users";
import { z } from "zod";

export const GET = route(async (req) => {
  const { user } = await getAuth(req);
  const cfg = getConfig();
  const body: MeResponse = { user, mode: cfg.mode, auth: cfg.auth, geocoder: getGeocoder()?.attribution ?? null };
  return json(body);
});

export const PATCH = route(async (req) => {
  const user = await requireUser(req);
  const input = await parseJson(req, profileSchema);
  await updateProfile(user, input);
  return json({ user: { ...user, displayName: input.displayName ?? user.displayName, avatarHue: input.avatarHue ?? user.avatarHue } });
});

export const DELETE = route(async (req) => {
  const user = await requireUser(req);
  const { confirm } = await parseJson(req, z.object({ confirm: z.string() }));
  if (confirm !== "DELETE") throw badRequest("Type DELETE to confirm.");
  if (user.isDemo) throw badRequest("Demo accounts can't be deleted. Use “Reset demo data” instead.");
  // Remove the sign-in first: if that fails, nothing has been deleted yet.
  await deleteAuthIdentity(user.id);
  await deleteAccount(user);
  if (getConfig().auth === "supabase") {
    await supabaseSignOut(req).catch(() => {});
    return json({ deleted: true });
  }
  return json({ deleted: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
