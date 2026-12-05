import "server-only";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_POLICY, type TrustPolicy } from "@/domain/policy";

const intFrom = (def: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).optional().default(def);
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

const envSchema = z.object({
  STALL_MODE: z.enum(["demo", "connected"]).default("demo"),
  /** Postgres connection string (Supabase transaction pooler). Required in connected mode. */
  DATABASE_URL: optionalString,
  /** Where demo mode keeps its embedded Postgres (PGlite). ":memory:" for tests. */
  PGLITE_DIR: optionalString,
  NEXT_PUBLIC_SUPABASE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  /** "supabase" (connected default) or "local" (demo personas; tests). */
  STALL_AUTH: z.enum(["supabase", "local"]).optional(),
  APP_URL: optionalString.pipe(z.url().optional()),
  SESSION_DAYS: intFrom(30, 1, 365),
  GEOCODER: z.enum(["nominatim", "none"]).default("nominatim"),
  NOMINATIM_URL: z.url().default("https://nominatim.openstreetmap.org"),
  GEOCODER_CONTACT: z.string().max(200).optional(),
  CODE_STALE_DAYS: intFrom(DEFAULT_POLICY.codeStaleDays, 1, 365),
  CODE_DISPUTE_THRESHOLD: intFrom(DEFAULT_POLICY.codeDisputeThreshold, 1, 20),
  CODE_RECENT_DAYS: intFrom(DEFAULT_POLICY.codeRecentDays, 1, 90),
  VERIFY_COOLDOWN_MINUTES: intFrom(DEFAULT_POLICY.verifyCooldownMinutes, 0, 1440),
  REVIEW_REPORT_HIDE_THRESHOLD: intFrom(DEFAULT_POLICY.reviewReportHideThreshold, 1, 50),
  LISTING_STALE_DAYS: intFrom(DEFAULT_POLICY.listingStaleDays, 7, 3650),
  DUPLICATE_RADIUS_M: intFrom(DEFAULT_POLICY.duplicateRadiusM, 10, 500),
});

export type AppConfig = {
  mode: "demo" | "connected";
  auth: "supabase" | "local";
  /** Set → Postgres over the network. Unset → embedded PGlite. */
  databaseUrl: string | null;
  /** PGlite data directory; null = in memory. */
  pgliteDir: string | null;
  supabase: { url: string; publishableKey: string; secretKey: string | null } | null;
  appUrl: string | null;
  sessionDays: number;
  geocoder: "nominatim" | "none";
  nominatimUrl: string;
  geocoderContact: string | null;
  policy: TrustPolicy;
  secureCookies: boolean;
};

let cached: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Stall configuration is invalid. Check your .env.local file:\n${problems}`);
  }
  const env = parsed.data;
  const auth = env.STALL_AUTH ?? (env.STALL_MODE === "connected" ? "supabase" : "local");
  const supabase =
    env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      ? { url: env.NEXT_PUBLIC_SUPABASE_URL, publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, secretKey: env.SUPABASE_SECRET_KEY ?? null }
      : null;

  if (env.STALL_MODE === "connected") {
    const missing = [
      !env.DATABASE_URL && env.STALL_AUTH !== "local" && "DATABASE_URL",
      auth === "supabase" && !env.NEXT_PUBLIC_SUPABASE_URL && "NEXT_PUBLIC_SUPABASE_URL",
      auth === "supabase" && !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    ].filter(Boolean);
    if (missing.length)
      throw new Error(`Connected mode needs these in .env.local: ${missing.join(", ")}. See README → "Connect Supabase".`);
  }
  // Never echo the value: a malformed URL is often just the password.
  if (env.DATABASE_URL && !/^postgres(ql)?:\/\/[^@\s]+@[^@\s/]+/.test(env.DATABASE_URL))
    throw new Error(
      'DATABASE_URL must be the full connection string ("postgresql://postgres.<ref>:<password>@<host>:6543/postgres"), not just the password. Copy it from Supabase → Connect → Transaction pooler. If your password contains @ # / ? or %, URL-encode it or reset it to letters and numbers.',
    );
  if (env.STALL_MODE === "demo" && auth === "supabase") throw new Error("Demo mode uses demo sign-in; remove STALL_AUTH=supabase.");

  const pglite = env.PGLITE_DIR ?? (env.STALL_MODE === "demo" ? "data/pglite-demo" : "data/pglite");
  cached = {
    mode: env.STALL_MODE,
    auth,
    databaseUrl: env.DATABASE_URL ?? null,
    pgliteDir: pglite === ":memory:" ? null : path.resolve(/*turbopackIgnore: true*/ process.cwd(), pglite),
    supabase,
    appUrl: env.APP_URL ?? null,
    sessionDays: env.SESSION_DAYS,
    geocoder: env.GEOCODER,
    nominatimUrl: env.NOMINATIM_URL,
    geocoderContact: env.GEOCODER_CONTACT ?? null,
    policy: {
      codeStaleDays: env.CODE_STALE_DAYS,
      codeDisputeThreshold: env.CODE_DISPUTE_THRESHOLD,
      codeRecentDays: env.CODE_RECENT_DAYS,
      verifyCooldownMinutes: env.VERIFY_COOLDOWN_MINUTES,
      reviewReportHideThreshold: env.REVIEW_REPORT_HIDE_THRESHOLD,
      listingStaleDays: env.LISTING_STALE_DAYS,
      duplicateRadiusM: env.DUPLICATE_RADIUS_M,
    },
    secureCookies: process.env.NODE_ENV === "production",
  };
  return cached;
}

/** Test helper: forget cached config after changing process.env. */
export function resetConfigForTests() {
  cached = null;
}
