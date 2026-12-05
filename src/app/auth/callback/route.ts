import { completeEmailLink } from "@/server/auth";
import { route } from "@/server/http";

/**
 * Landing point for Supabase email links (verify email, confirm sign-up,
 * reset password, change email). A successful link marks the email verified. Exchanges the one-time code for a session cookie, then sends
 * the person on. Only same-site relative paths are allowed as `next`.
 */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const rawNext = url.searchParams.get("next") ?? "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\") ? rawNext : "/";
  const result = await completeEmailLink(req, {
    code: url.searchParams.get("code"),
    tokenHash: url.searchParams.get("token_hash"),
    type: url.searchParams.get("type"),
  });
  const dest = new URL(result.ok ? next : `/auth/link-expired`, url.origin);
  // Any link we sent proves the address; the app shows a "verified" toast.
  if (result.ok && result.type !== "recovery") dest.searchParams.set("verified", "1");
  return new Response(null, { status: 303, headers: { Location: dest.toString(), "Cache-Control": "no-store" } });
});
