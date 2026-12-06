/**
 * Request validation shared by the client (for inline errors) and the server
 * (the source of truth). Never trust client-side validation alone.
 */
import { z } from "zod";
import {
  ACCESS_METHODS,
  ACCESS_TYPES,
  AMENITIES,
  FEE_STATUSES,
  LIMITS,
  REPORT_REASONS,
  REPORT_TARGETS,
  TRI_STATES,
  VENUE_CATEGORIES,
  VERIFY_FAIL_REASONS,
} from "./constants";
import { normalizeCodeInput } from "./codePolicy";
import { INDOOR_LIMITS } from "./indoor";
import { CHECKIN_STATES, WAITS } from "./liveStatus";
import { isValidTimezone, validateHours, type WeeklyHours } from "./hours";
import { cleanLine, cleanMultiline } from "./text";

const line = (max: number) => z.string().transform(cleanLine).pipe(z.string().max(max));
const optionalLine = (max: number) =>
  z
    .string()
    .transform(cleanLine)
    .pipe(z.string().max(max))
    .transform((s) => (s.length ? s : null))
    .nullable()
    .optional();
const optionalText = (max: number) =>
  z
    .string()
    .transform(cleanMultiline)
    .pipe(z.string().max(max, `Keep it under ${max} characters.`))
    .transform((s) => (s.length ? s : null))
    .nullable()
    .optional();

export const latSchema = z.number().finite().min(-90).max(90);
export const lngSchema = z.number().finite().min(-180).max(180);
export const idSchema = z.string().regex(/^[a-z0-9]{6,32}$/, "Invalid id");
export const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "Invalid request id");

/** Access codes are strings: leading zeros, letters, spaces, # and * survive intact. */
export const accessCodeSchema = z
  .string({ error: "Enter the code." })
  .transform(normalizeCodeInput)
  .pipe(
    z
      .string()
      .min(LIMITS.codeMin, "Enter the code.")
      .max(LIMITS.codeMax, `Codes can be up to ${LIMITS.codeMax} characters.`),
  );

export const hoursSchema = z
  .custom<WeeklyHours>((v) => validateHours(v), { message: "Hours are not in a valid format." })
  .nullable();

export const timezoneSchema = z.string().refine(isValidTimezone, "Unknown timezone.");

const amenityValues = z.enum(["yes", "no"]);
export const amenityMapSchema = z
  .partialRecord(z.enum(AMENITIES), z.enum(TRI_STATES))
  .optional()
  .default({});

export const feeSchema = z
  .object({
    status: z.enum(FEE_STATUSES),
    amountMinor: z.number().int().min(0).max(100000).nullable().optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code like USD.")
      .nullable()
      .optional(),
    note: optionalLine(LIMITS.feeNoteMax),
  })
  .superRefine((f, ctx) => {
    if (f.status === "paid" && f.amountMinor != null && !f.currency) {
      ctx.addIssue({ code: "custom", path: ["currency"], message: "Add the currency for the fee." });
    }
  });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");

export const reviewObservationSchema = z
  .object({
    soap: amenityValues.nullable().optional(),
    toiletPaper: amenityValues.nullable().optional(),
    temporarilyClosed: z.boolean().optional(),
  })
  .optional()
  .default({});

/** `today` is the latest acceptable date; callers pass the user's local date (client) or UTC+14h (server). */
export function reviewSchema(today: string) {
  return z.object({
    overall: z.number({ error: "Choose an overall rating." }).int().min(1, "Choose an overall rating.").max(5),
    cleanliness: z.number().int().min(0, "Cleanliness is 0 to 10.").max(10, "Cleanliness is 0 to 10.").nullable().optional(),
    body: optionalText(LIMITS.reviewMax),
    visitDate: isoDate
      .refine((d) => d <= today, "Visit date can't be in the future.")
      .refine((d) => d >= "2000-01-01", "Use a more recent date."),
    observations: reviewObservationSchema,
  });
}
export type ReviewInput = z.infer<ReturnType<typeof reviewSchema>>;

export const venueInputSchema = z.object({
  name: line(LIMITS.nameMax).pipe(z.string().min(1, "Add the place name.")),
  category: z.enum(VENUE_CATEGORIES).default("other"),
  lat: latSchema,
  lng: lngSchema,
  addressLine: optionalLine(160),
  locality: optionalLine(80),
  region: optionalLine(80),
  postalCode: optionalLine(20),
  countryCode: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable()
    .optional(),
  timezone: timezoneSchema,
  hours: hoursSchema.optional(),
});

/** Floor, zone, entrance and ordered steps. Blank steps are dropped. */
export const indoorSchema = z.object({
  floor: optionalLine(INDOOR_LIMITS.floorMax),
  zone: optionalLine(INDOOR_LIMITS.zoneMax),
  entrance: optionalLine(INDOOR_LIMITS.entranceMax),
  steps: z
    .array(z.string().transform(cleanLine).pipe(z.string().max(INDOOR_LIMITS.stepMax, `Keep each step under ${INDOOR_LIMITS.stepMax} characters.`)))
    .max(INDOOR_LIMITS.stepsMax + 4)
    .transform((a) => a.filter(Boolean))
    .pipe(z.array(z.string()).max(INDOOR_LIMITS.stepsMax, `Use at most ${INDOOR_LIMITS.stepsMax} steps.`))
    .optional()
    .default([]),
});
export type IndoorInput = z.infer<typeof indoorSchema>;

export const bathroomFieldsSchema = z.object({
  label: optionalLine(LIMITS.labelMax),
  findingInstructions: optionalText(LIMITS.instructionsMax),
  indoor: indoorSchema.optional(),
  accessType: z.enum(ACCESS_TYPES).default("unknown"),
  purchaseRequired: z.enum(TRI_STATES).default("unknown"),
  fee: feeSchema.optional(),
  accessMethod: z.enum(ACCESS_METHODS, { error: "Choose how people get in, or pick “I don't know”." }),
  hours: hoursSchema.optional(),
  amenities: amenityMapSchema,
});

export const createBathroomSchema = z
  .object({
    clientRequestId: requestIdSchema,
    venueId: idSchema.nullable().optional(),
    venue: venueInputSchema.nullable().optional(),
    bathroom: bathroomFieldsSchema,
    /** Bathroom-specific coordinates when they differ from the venue's. */
    point: z.object({ lat: latSchema, lng: lngSchema }).nullable().optional(),
    code: accessCodeSchema.nullable().optional(),
    codeAcknowledged: z.boolean().optional(),
    acknowledgedDistinctFrom: z.array(idSchema).max(20).optional().default([]),
  })
  .superRefine((v, ctx) => {
    if (!v.venueId && !v.venue) ctx.addIssue({ code: "custom", path: ["venue"], message: "Choose a place." });
    if (v.code && v.bathroom.accessMethod !== "code") {
      ctx.addIssue({ code: "custom", path: ["code"], message: "A code was entered but the access method isn't “code”." });
    }
    if (v.code && !v.codeAcknowledged) {
      ctx.addIssue({ code: "custom", path: ["codeAcknowledged"], message: "Confirm this code is for a bathroom people are allowed to use." });
    }
  });
export type CreateBathroomInput = z.infer<typeof createBathroomSchema>;

export const duplicateCheckSchema = z.object({
  lat: latSchema,
  lng: lngSchema,
  name: z.string().max(LIMITS.nameMax),
  label: z.string().max(LIMITS.labelMax).nullable().optional(),
  venueId: idSchema.nullable().optional(),
});

export const editBathroomSchema = z.object({
  clientRequestId: requestIdSchema,
  note: optionalText(300),
  changes: z
    .object({
      name: line(LIMITS.nameMax).pipe(z.string().min(1)).optional(),
      category: z.enum(VENUE_CATEGORIES).optional(),
      addressLine: optionalLine(160),
      point: z.object({ lat: latSchema, lng: lngSchema }).optional(),
      label: optionalLine(LIMITS.labelMax),
      findingInstructions: optionalText(LIMITS.instructionsMax),
      indoor: indoorSchema.optional(),
      accessType: z.enum(ACCESS_TYPES).optional(),
      purchaseRequired: z.enum(TRI_STATES).optional(),
      fee: feeSchema.optional(),
      accessMethod: z.enum(ACCESS_METHODS).optional(),
      venueHours: hoursSchema.optional(),
      bathroomHours: hoursSchema.optional(),
      amenities: z.partialRecord(z.enum(AMENITIES), z.enum(TRI_STATES)).optional(),
      confirmDetails: z.boolean().optional(),
    })
    .refine((c) => Object.keys(c).length > 0, "Nothing to change."),
});
export type EditBathroomInput = z.infer<typeof editBathroomSchema>;

export const submitCodeSchema = z.object({
  clientRequestId: requestIdSchema,
  code: accessCodeSchema,
  acknowledged: z.literal(true, { error: "Confirm this code is for a bathroom people are allowed to use." }),
  /** The version the person saw when they typed a replacement (for honest feedback on races). */
  replacesVersionId: idSchema.nullable().optional(),
});

export const checkinSchema = z.object({
  state: z.enum(CHECKIN_STATES),
  wait: z.enum(WAITS).nullable().optional(),
});

export const verifyCodeSchema = z.object({
  outcome: z.enum(["worked", "failed"]),
  reason: z.enum(VERIFY_FAIL_REASONS).nullable().optional(),
});

export const reportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: idSchema,
    reason: z.string(),
    details: optionalText(LIMITS.reportDetailsMax),
  })
  .superRefine((r, ctx) => {
    const allowed = REPORT_REASONS[r.targetType] as readonly string[];
    if (!allowed.includes(r.reason)) ctx.addIssue({ code: "custom", path: ["reason"], message: "Choose a reason." });
  });

export const displayNameSchema = line(LIMITS.displayNameMax).pipe(
  z
    .string()
    .min(2, "Use at least 2 characters.")
    .refine((s) => !/@/.test(s), "Don't use an email address as your display name."),
);

export const signUpSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254)),
  password: z
    .string()
    .min(LIMITS.passwordMin, `Use at least ${LIMITS.passwordMin} characters.`)
    .max(LIMITS.passwordMax),
  displayName: displayNameSchema,
});
export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password.").max(LIMITS.passwordMax),
});
export const profileSchema = z.object({
  displayName: displayNameSchema.optional(),
  avatarHue: z.number().int().min(0).max(359).optional(),
});

export const moderationActionSchema = z.object({
  action: z.enum([
    "resolve_report",
    "dismiss_report",
    "set_listing_status",
    "withdraw_code",
    "restore_code",
    "remove_review",
    "restore_review",
    "apply_edit",
    "reject_edit",
    "merge_bathroom",
  ]),
  targetId: idSchema,
  reason: z.string().trim().min(3, "Add a short reason for the audit log.").max(300),
  listingStatus: z.enum(["active", "temporarily_unavailable", "permanently_closed", "removed"]).optional(),
  mergeIntoId: idSchema.optional(),
});

/** Flatten zod issues into a { field: message } map for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
