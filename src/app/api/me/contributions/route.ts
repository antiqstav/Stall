import { requireUser } from "@/server/auth";
import { json, route } from "@/server/http";
import { contributions } from "@/server/repos/users";

export const GET = route(async (req) => json(await contributions(await requireUser(req))));
