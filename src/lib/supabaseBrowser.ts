"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/**
 * Whether Stall sends verification emails and asks people to verify. Off until
 * the Supabase project has custom SMTP: the built-in sender only reaches the
 * project's own team. Sign-up never needs it either way. Set
 * NEXT_PUBLIC_EMAIL_VERIFICATION=on to turn it back on. Accounts already
 * verified keep their checkmark.
 */
export const EMAIL_VERIFICATION = process.env.NEXT_PUBLIC_EMAIL_VERIFICATION === "on";

/**
 * Browser Supabase client (session kept in cookies so the server can read it).
 * Returns null when Supabase isn't configured (demo mode).
 */
export function supabaseBrowser(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  client = url && key ? createBrowserClient(url, key) : null;
  return client;
}

/** Where Supabase email links should land, returning the person to `next`. */
export function authRedirect(next: string) {
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
}

/** Plain-language versions of Supabase auth errors. Never confirms whether an account exists. */
export function authMessage(err: { message?: string; code?: string; status?: number } | null | undefined): string {
  const code = err?.code ?? "";
  const msg = (err?.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login")) return "That email and password don't match.";
  if (code === "email_not_confirmed" || msg.includes("not confirmed")) return "Please confirm your email first. Check your inbox for the link.";
  if (code === "weak_password" || msg.includes("password should")) return "Choose a longer password — at least 10 characters, ideally a few words.";
  if (code === "same_password") return "That's your current password. Choose a new one.";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || err?.status === 429)
    return "Too many attempts. Please wait a minute and try again.";
  if (code === "email_address_invalid" || msg.includes("invalid email")) return "Enter a valid email address.";
  if (code === "user_already_exists" || msg.includes("already registered")) return "An account with that email already exists. Try signing in instead.";
  if (code === "signup_disabled") return "New sign-ups are paused right now.";
  if (msg.includes("fetch") || msg.includes("network")) return "You seem to be offline. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}

/**
 * Emails a one-time link that proves the person owns their address. Opening it
 * (on this device) marks the account verified. Never creates an account.
 */
export async function sendVerifyLink(email: string, next: string) {
  const sb = supabaseBrowser();
  if (!sb) return { error: { message: "not configured" } };
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: authRedirect(next) } });
  return { error };
}
