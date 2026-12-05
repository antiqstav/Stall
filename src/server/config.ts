import "server-only";
import path from "node:path";
import { z } from "zod";
import { DEFAULT_POLICY, type TrustPolicy } from "@/domain/policy";

const intFrom = (def: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).optional().default(def);

const envSchema = z.object({
  STALL_MODE: z.enum(["demo", "connected"]).default("demo"),
  DATABASE_PATH: z.string().optional(),
  APP_URL: z.url().optional(),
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
  databasePath: string;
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
  const defaultDb = env.STALL_MODE === "demo" ? "data/stall-demo.sqlite" : "data/stall.sqlite";
  const dbPath = env.DATABASE_PATH ?? defaultDb;
  cached = {
    mode: env.STALL_MODE,
    databasePath: dbPath === ":memory:" ? dbPath : path.resolve(/*turbopackIgnore: true*/ process.cwd(), dbPath),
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
