import { idFromRef } from "@/domain/text";
import { requireUser } from "@/server/auth";
import { json, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { saveBathroom, unsaveBathroom } from "@/server/repos/users";

type Ctx = { params: Promise<{ id: string }> };

export const PUT = route<Ctx>(async (req, ctx) => {
  const user = requireUser(req);
  rateLimit("save", user.id);
  saveBathroom(user, idFromRef((await ctx.params).id));
  return json({ saved: true });
});

export const DELETE = route<Ctx>(async (req, ctx) => {
  const user = requireUser(req);
  unsaveBathroom(user, idFromRef((await ctx.params).id));
  return json({ saved: false });
});
