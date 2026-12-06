import { z } from "zod";
import { json, parseJson, route } from "@/server/http";
import { clientKey, rateLimit } from "@/server/rateLimit";
import { optedOut, recordLook } from "@/server/repos/needs";

const pingSchema = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });

/**
 * "Someone looked for a bathroom here": the center of a street-level map view
 * the browser held still for a few seconds. Counted once per person, square
 * and day; the coordinates and the IP are never stored. See docs/NEED_ZONES.md.
 */
export const POST = route(async (req) => {
  const p = await parseJson(req, pingSchema);
  if (!optedOut(req)) {
    await rateLimit("needPing", clientKey(req));
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
    await recordLook(p, `${ip}|${req.headers.get("user-agent") ?? ""}`);
  }
  // Same answer either way, so the response says nothing about whether it counted.
  return json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
