/** API response shapes shared by server and client. */
import type {
  AccessMethod,
  AccessType,
  Amenity,
  FeeStatus,
  ListingStatus,
  ReportReason,
  ReportTarget,
  Role,
  TriState,
  VenueCategory,
} from "./constants";
import type { CodeStatus } from "./codePolicy";
import type { IndoorDirections } from "./indoor";
import type { CheckinState, LiveStatus, Wait } from "./liveStatus";
import type { WeeklyHours } from "./hours";
import type { UsualTimes } from "./usualTimes";

export type AmenityState = {
  value: TriState;
  /** People whose latest report matches `value`. */
  supporting: number;
  /** People whose latest report disagrees. */
  conflicting: number;
  updatedAt: string | null;
};
export type AmenitySummary = Record<Amenity, AmenityState>;

/** Derived access state shown on cards: */
export type CodeAvailability =
  | "no_code" // No code required
  | "code_available" // Code required; community code available
  | "code_unknown" // Code required; current code unknown (or hidden as disputed)
  | "ask_staff"
  | "unknown"; // Access method unknown

export type CodeSummary = {
  status: CodeStatus;
  lastWorkedAt: string;
  recentlyWorking: boolean;
};

export type RatingSummary = {
  average: number | null;
  count: number;
  cleanlinessAverage: number | null;
  cleanlinessCount: number;
  /** 0–10 estimate for ranking (average pulled toward a neutral prior). */
  cleanlinessScore: number;
  bayesian: number;
};

export type BathroomSummary = {
  id: string;
  ref: string;
  venueId: string;
  name: string;
  label: string | null;
  /** Where it is inside the venue, for "Level 2 · East wing" on cards. */
  floor: string | null;
  zone: string | null;
  category: VenueCategory;
  lat: number;
  lng: number;
  addressShort: string | null;
  accessType: AccessType;
  purchaseRequired: TriState;
  feeStatus: FeeStatus;
  accessMethod: AccessMethod;
  codeAvailability: CodeAvailability;
  code: CodeSummary | null;
  rating: RatingSummary;
  hours: WeeklyHours | null;
  hoursSource: "bathroom" | "venue" | null;
  timezone: string;
  amenities: AmenitySummary;
  listingStatus: ListingStatus;
  detailsConfirmedAt: string;
  openClosureReports: number;
  isSample: boolean;
  siblingCount: number;
  /** Is it usable right now, per recent check-ins. Null when nobody has reported lately. */
  live: LiveStatus | null;
};

export type PublicCode = {
  versionId: string;
  /** Present only while the code is visible under the freshness policy. */
  code: string | null;
  status: CodeStatus;
  submittedAt: string;
  lastWorkedAt: string;
  lastConfirmedAt: string | null;
  confirmations: number;
  failuresSinceLastWorked: number;
  lastFailedAt: string | null;
  visible: boolean;
};

export type PublicAuthor = { id: string; displayName: string; avatarHue: number; isSample: boolean; isFormer: boolean; verified: boolean };

export type ReviewDTO = {
  id: string;
  author: PublicAuthor;
  overall: number;
  cleanliness: number | null;
  body: string | null;
  visitDate: string;
  observations: { soap: "yes" | "no" | null; toiletPaper: "yes" | "no" | null; temporarilyClosed: boolean };
  createdAt: string;
  updatedAt: string;
  moderationState: "visible" | "hidden_pending_review" | "removed";
  isSample: boolean;
  isMine: boolean;
};

export type BathroomDetail = BathroomSummary & {
  venue: {
    id: string;
    name: string;
    category: VenueCategory;
    addressLine: string | null;
    locality: string | null;
    region: string | null;
    postalCode: string | null;
    countryCode: string | null;
    lat: number;
    lng: number;
    hours: WeeklyHours | null;
    hoursUpdatedAt: string | null;
  };
  bathroomHours: WeeklyHours | null;
  findingInstructions: string | null;
  indoor: IndoorDirections;
  /** Usual line length by hour, from past check-ins. Null until there are enough. */
  usualTimes: UsualTimes | null;
  fee: { status: FeeStatus; amountMinor: number | null; currency: string | null; note: string | null };
  statusNote: string | null;
  mergedIntoRef: string | null;
  currentCode: PublicCode | null;
  ratingDistribution: [number, number, number, number, number];
  reviews: ReviewDTO[];
  reviewsNextCursor: string | null;
  createdAt: string;
  createdBy: PublicAuthor | null;
  siblings: { id: string; ref: string; label: string | null; floor: string | null; zone: string | null; accessMethod: AccessMethod }[];
  /** Link to the venue page that lists every bathroom there by floor. */
  venueRef: string;
  recentObservations: { soapNo: number; paperNo: number; closedReports: number; since: string };
  viewer: {
    signedIn: boolean;
    saved: boolean;
    myReview: ReviewDTO | null;
    myVerification: { versionId: string; outcome: "worked" | "failed"; at: string } | null;
    /** The viewer's own still-current check-in. */
    myCheckin: { state: CheckinState; wait: Wait | null; at: string } | null;
    isModerator: boolean;
  };
};

/** A venue with every bathroom there, for the venue page. */
export type VenueDetail = {
  id: string;
  ref: string;
  name: string;
  category: VenueCategory;
  addressLine: string | null;
  locality: string | null;
  lat: number;
  lng: number;
  timezone: string;
  hours: WeeklyHours | null;
  isSample: boolean;
  bathrooms: BathroomSummary[];
};

export type SessionUser = {
  id: string;
  displayName: string;
  avatarHue: number;
  role: Role;
  isDemo: boolean;
  email: string | null;
  /** Confirmed their email through a link we sent. Shown as a public checkmark. */
  emailVerified: boolean;
};

export type MeResponse = { user: SessionUser | null; mode: "demo" | "connected"; auth: "supabase" | "local"; geocoder: string | null };

export type DuplicateCandidate = {
  id: string;
  ref: string;
  venueId: string;
  name: string;
  label: string | null;
  distanceM: number;
  reason: "same_name_nearby" | "very_close" | "same_venue";
  strong: boolean;
};

export type SearchResult = {
  kind: "venue" | "place";
  id: string;
  title: string;
  subtitle: string | null;
  lat: number;
  lng: number;
  bbox?: [number, number, number, number] | null;
  bathroomRef?: string;
};

export type ReportDTO = {
  id: string;
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details: string | null;
  state: "open" | "resolved" | "dismissed";
  createdAt: string;
  reporter: PublicAuthor;
};
