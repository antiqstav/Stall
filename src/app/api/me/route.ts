import { profileSchema } from "@/domain/validation";
import type { MeResponse } from "@/domain/types";
import { clearSessionCookie, getAuth, requireUser } from "@/server/auth";
import { getConfig } from "@/server/config";
import { getGeocoder } from "@/server/geocode";
import { json, parseJson, route } from "@/server/http";
import { badRequest } from "@/server/errors";
import { deleteAccount, updateProfile } from "@/server/repos/users";
import { z } from "zod";

export const GET = route(async (req) => {
  const { user } = getAuth(req);
  const body: MeResponse = { user, mode: getConfig().mode, geocoder: getGeocoder()?.attribution ?? null };
  return json(body);
});

export const PATCH = route(async (req) => {
  const user = requireUser(req);
  const input = await parseJson(req, profileSchema);
  updateProfile(user, input);
  return json({ user: getAuth(req).user });
});

export const DELETE = route(async (req) => {
  const user = requireUser(req);
  const { confirm } = await parseJson(req, z.object({ confirm: z.string() }));
  if (confirm !== "DELETE") throw badRequest("Type DELETE to confirm.");
  if (user.isDemo) throw badRequest("Demo accounts can't be deleted. Use “Reset demo data” instead.");
  deleteAccount(user);
  return json({ deleted: true }, { headers: { "Set-Cookie": clearSessionCookie() } });
});
