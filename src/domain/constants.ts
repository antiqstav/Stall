/**
 * Shared vocabulary for Stall. Used by both the server and the client so the
 * same labels, enums and limits apply everywhere.
 */

export const VENUE_CATEGORIES = [
  "cafe",
  "restaurant",
  "bar",
  "library",
  "park",
  "shopping_center",
  "store",
  "transit",
  "museum",
  "hotel",
  "community_center",
  "office",
  "standalone",
  "other",
] as const;
export type VenueCategory = (typeof VENUE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<VenueCategory, string> = {
  cafe: "Café",
  restaurant: "Restaurant",
  bar: "Bar or pub",
  library: "Library",
  park: "Park",
  shopping_center: "Shopping center",
  store: "Store",
  transit: "Transit station",
  museum: "Museum or gallery",
  hotel: "Hotel",
  community_center: "Community center",
  office: "Office building",
  standalone: "Standalone restroom",
  other: "Other",
};

/** Who may use the bathroom. Fees and purchase rules are modeled separately. */
export const ACCESS_TYPES = ["public", "customers_only", "permission_required", "unknown"] as const;
export type AccessType = (typeof ACCESS_TYPES)[number];
export const ACCESS_TYPE_LABELS: Record<AccessType, string> = {
  public: "Public",
  customers_only: "Customers only",
  permission_required: "Ask permission",
  unknown: "Access not added yet",
};
export const ACCESS_TYPE_HELP: Record<AccessType, string> = {
  public: "Anyone can use it.",
  customers_only: "Meant for customers or patrons.",
  permission_required: "Ask staff before using it.",
  unknown: "Nobody has reported who may use it yet.",
};

export const TRI_STATES = ["yes", "no", "unknown"] as const;
export type TriState = (typeof TRI_STATES)[number];

export const FEE_STATUSES = ["free", "paid", "unknown"] as const;
export type FeeStatus = (typeof FEE_STATUSES)[number];

/** How a person gets in. Whether a community code exists is derived from code versions. */
export const ACCESS_METHODS = ["no_code", "code", "ask_staff", "unknown"] as const;
export type AccessMethod = (typeof ACCESS_METHODS)[number];
export const ACCESS_METHOD_LABELS: Record<AccessMethod, string> = {
  no_code: "No code needed",
  code: "Uses a door code",
  ask_staff: "Ask staff for access",
  unknown: "I don't know",
};

export const LISTING_STATUSES = [
  "active",
  "temporarily_unavailable",
  "permanently_closed",
  "removed",
  "merged",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** Amenities with yes / no / unknown semantics. Unknown is the absence of reports. */
export const AMENITIES = [
  "step_free_entry",
  "accessible_stall",
  "grab_bars",
  "elevator_access",
  "gender_neutral",
  "single_user",
  "changing_table",
  "menstrual_products",
] as const;
export type Amenity = (typeof AMENITIES)[number];
export const AMENITY_LABELS: Record<Amenity, string> = {
  step_free_entry: "Step-free entry",
  accessible_stall: "Accessible stall",
  grab_bars: "Grab bars",
  elevator_access: "Elevator to bathroom",
  gender_neutral: "Gender-neutral option",
  single_user: "Single-user room",
  changing_table: "Changing table",
  menstrual_products: "Menstrual products",
};
export const ACCESSIBILITY_AMENITIES: Amenity[] = [
  "step_free_entry",
  "accessible_stall",
  "grab_bars",
  "elevator_access",
];

export const REPORT_TARGETS = ["bathroom", "review", "code"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_REASONS = {
  bathroom: ["closed_temporarily", "closed_permanently", "wrong_location", "duplicate", "not_a_bathroom", "other"],
  review: ["harassment", "personal_info", "spam", "off_topic", "misleading", "other"],
  code: ["restricted_code", "personal_info", "other"],
} as const;
export type ReportReason =
  | (typeof REPORT_REASONS)["bathroom"][number]
  | (typeof REPORT_REASONS)["review"][number]
  | (typeof REPORT_REASONS)["code"][number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  closed_temporarily: "Temporarily closed",
  closed_permanently: "Permanently closed",
  wrong_location: "Wrong location or details",
  duplicate: "Duplicate listing",
  not_a_bathroom: "Not a usable bathroom",
  harassment: "Harassment or hate",
  personal_info: "Shares personal information",
  spam: "Spam or advertising",
  off_topic: "Not about the bathroom",
  misleading: "Misleading",
  restricted_code: "Residential, employee or restricted-area code",
  other: "Something else",
};

/** Reasons that hide content right away while a moderator reviews it. */
export const IMMEDIATE_HIDE_REASONS: ReportReason[] = ["restricted_code", "personal_info"];

export const VERIFY_FAIL_REASONS = ["code_rejected", "venue_closed", "door_unclear", "other"] as const;
export type VerifyFailReason = (typeof VERIFY_FAIL_REASONS)[number];
export const VERIFY_FAIL_REASON_LABELS: Record<VerifyFailReason, string> = {
  code_rejected: "The keypad rejected it",
  venue_closed: "The venue was closed",
  door_unclear: "Not sure I had the right door",
  other: "Something else",
};

export const LIMITS = {
  nameMax: 120,
  labelMax: 80,
  instructionsMax: 500,
  codeMin: 1,
  codeMax: 32,
  reviewMax: 600,
  reportDetailsMax: 500,
  displayNameMax: 40,
  passwordMin: 10,
  passwordMax: 200,
  feeNoteMax: 120,
} as const;

export const ROLES = ["member", "moderator"] as const;
export type Role = (typeof ROLES)[number];
