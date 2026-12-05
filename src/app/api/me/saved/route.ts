import { requireUser } from "@/server/auth";
import { json, route } from "@/server/http";
import { listSaved } from "@/server/repos/users";

export const GET = route(async (req) => json({ results: await listSaved(await requireUser(req)) }));
