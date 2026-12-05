import { completeEmailLink } from "@/server/auth";
import { route } from "@/server/http";
import { safeNext } from "@/lib/safeNext";

/**
 * Landing point for Supabase email links (verify email, confirm sign-up,
 * reset password, change email). Accepts `token_hash` links from the
 * templates in supabase/templates, which work on any device, and older PKCE
 * `code` links, which only work in the browser that asked for them. A
 * successful link signs that browser in and marks the email verified.
 * Only same-site paths are allowed as `next`.
 */
export const GET = route(async (req) => {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"), url.origin);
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
