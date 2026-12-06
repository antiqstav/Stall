import "server-only";
import type { Amenity } from "@/domain/constants";
import { uniformWeek, type WeeklyHours } from "@/domain/hours";
import { dayIndex, hourIndex, STORE_ZOOM, tileOf } from "@/domain/needZones";
import { normalizeName } from "@/domain/text";
import { getConfig } from "./config";
import { newId, now, one, run, tx } from "./db";

/**
 * Synthetic demo dataset. Every venue name is invented, every row is flagged
 * `is_sample`, and the UI labels them "Sample". Coordinates fall in downtown
 * Portland, Oregon purely to give the map a coherent area; the venues, codes
 * and reviews do not describe any real business.
 */

export const DEMO_CENTER = { lat: 45.5205, lng: -122.679 };
const TZ = "America/Los_Angeles";

type SeedBathroom = {
  label?: string;
  instructions?: string;
  indoor?: { floor?: string; zone?: string; entrance?: string; steps?: string[] };
  access: "public" | "customers_only" | "permission_required" | "unknown";
  purchase: "yes" | "no" | "unknown";
  fee?: { status: "free" | "paid" | "unknown"; amountMinor?: number; currency?: string; note?: string };
  method: "no_code" | "code" | "ask_staff" | "unknown";
  code?: { value: string; submittedDaysAgo: number; workedBy?: number[]; failedBy?: { user: number; daysAgo: number }[] };
  amenities?: Partial<Record<Amenity, "yes" | "no">>;
  bathroomHours?: WeeklyHours;
  confirmedDaysAgo: number;
  /** Sample usual-times totals, so the demo has a pattern to show. */
  usual?: keyof typeof USUAL_PROFILES;
  reviews?: { user: number; overall: number; clean?: number; body?: string; daysAgo: number; soap?: "yes" | "no"; paper?: "yes" | "no" }[];
};
type SeedVenue = {
  name: string;
  category: string;
  lat: number;
  lng: number;
  address?: string;
  hours: WeeklyHours | null;
  bathrooms: SeedBathroom[];
};

/**
 * Typical line by hour (0 none … 2 long) for sample bathrooms, weekdays then
 * weekends. Hours not listed get no reports.
 */
const USUAL_PROFILES = {
  lunch: {
    weekday: { 9: 0, 10: 0, 11: 0.6, 12: 1.8, 13: 1.7, 14: 0.8, 15: 0.2, 16: 0.2, 17: 0.6, 18: 0.9, 19: 0.3 },
    weekend: { 11: 0.4, 12: 1.2, 13: 1.6, 14: 1.3, 15: 0.9, 16: 0.5, 17: 0.2 },
  },
  commute: {
    weekday: { 6: 0.3, 7: 1.3, 8: 1.8, 9: 0.9, 10: 0.2, 11: 0.1, 12: 0.5, 13: 0.3, 14: 0.1, 15: 0.4, 16: 1.2, 17: 1.9, 18: 1.1, 19: 0.3, 20: 0.1 },
    weekend: { 9: 0.1, 10: 0.2, 11: 0.4, 12: 0.6, 13: 0.5, 14: 0.4, 15: 0.3, 16: 0.2, 17: 0.1 },
  },
  market: {
    weekday: { 8: 0, 9: 0, 10: 0.1, 11: 0.3, 12: 1.1, 13: 0.9, 14: 0.3, 15: 0.2, 16: 0.2, 17: 0.4 },
    weekend: { 8: 0.2, 9: 0.8, 10: 1.5, 11: 1.9, 12: 1.8, 13: 1.4, 14: 0.9, 15: 0.5, 16: 0.2 },
  },
} satisfies Record<string, Record<"weekday" | "weekend", Record<number, number>>>;

/** Spread a profile into stored totals: about 5 line reports per busy hour, split by how long the line usually is. */
function usualRows(profile: (typeof USUAL_PROFILES)[keyof typeof USUAL_PROFILES]) {
  const rows: { dow: number; hour: number; none: number; short: number; long: number }[] = [];
  for (let dow = 1; dow <= 7; dow++) {
    const hours: Record<number, number> = dow >= 6 ? profile.weekend : profile.weekday;
    for (const [h, score] of Object.entries(hours)) {
      const n = dow >= 6 ? 3 : 2;
      const long = Math.round(Math.max(0, score - 1) * n);
      const short = Math.round(Math.min(1, score) * n) - long;
      rows.push({ dow, hour: Number(h), none: n - short - long, short: Math.max(0, short), long });
    }
  }
  return rows;
}

const week = (mf: [string, string] | null, sat: [string, string] | null, sun: [string, string] | null): WeeklyHours => ({
  mon: mf ? [mf] : [],
  tue: mf ? [mf] : [],
  wed: mf ? [mf] : [],
  thu: mf ? [mf] : [],
  fri: mf ? [mf] : [],
  sat: sat ? [sat] : [],
  sun: sun ? [sun] : [],
});

const VENUES: SeedVenue[] = [
  {
    name: "Larkspur Branch Library",
    category: "library",
    lat: 45.5195,
    lng: -122.683,
    address: "418 Larkspur Way",
    hours: week(["10:00", "20:00"], ["10:00", "18:00"], ["12:00", "17:00"]),
    bathrooms: [
      {
        label: "Ground floor, by the children's area",
        instructions: "Walk past the front desk and turn left at the picture books. Doors are on the right.",
        indoor: { floor: "Ground floor", zone: "Children's area", entrance: "Main doors on Larkspur Way" },
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { step_free_entry: "yes", accessible_stall: "yes", grab_bars: "yes", changing_table: "yes", elevator_access: "yes" },
        confirmedDaysAgo: 4,
        reviews: [
          { user: 0, overall: 5, clean: 10, body: "Spotless and quiet. The changing table folds down in the larger stall.", daysAgo: 4, soap: "yes", paper: "yes" },
          { user: 1, overall: 4, clean: 8, body: "Can get busy after school lets out, but always stocked.", daysAgo: 12 },
          { user: 2, overall: 4, daysAgo: 30 },
        ],
      },
      {
        label: "Level 2, near the study rooms",
        indoor: {
          floor: "Level 2",
          zone: "Study rooms",
          entrance: "Main doors on Larkspur Way",
          steps: ["Take the elevator behind the front desk to Level 2", "Turn right out of the elevator", "Walk past the study rooms", "Single-user room at the end of the hallway"],
        },
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { gender_neutral: "yes", single_user: "yes", elevator_access: "yes", step_free_entry: "yes" },
        confirmedDaysAgo: 20,
        reviews: [{ user: 3, overall: 5, clean: 8, body: "Single room with a lock — nice and private.", daysAgo: 20 }],
      },
    ],
  },
  {
    name: "Quill & Kettle Café",
    category: "cafe",
    lat: 45.523,
    lng: -122.681,
    address: "77 Inkwell Street",
    hours: week(["07:00", "18:00"], ["08:00", "17:00"], ["08:00", "15:00"]),
    bathrooms: [
      {
        instructions: "Back corner past the pastry case. Keypad on the door; the code is on your receipt.",
        access: "customers_only",
        purchase: "yes",
        fee: { status: "free" },
        method: "code",
        code: { value: "0042#", submittedDaysAgo: 9, workedBy: [1, 2, 4] },
        amenities: { single_user: "yes", gender_neutral: "yes", step_free_entry: "yes", changing_table: "no" },
        confirmedDaysAgo: 9,
        reviews: [
          { user: 1, overall: 4, clean: 8, body: "Clean single room. Code worked first try.", daysAgo: 1 },
          { user: 2, overall: 3, clean: 5, body: "Fine, a bit cramped.", daysAgo: 5, paper: "yes" },
        ],
      },
    ],
  },
  {
    name: "Northbank Market Hall",
    category: "shopping_center",
    lat: 45.5245,
    lng: -122.676,
    address: "1 Northbank Plaza",
    hours: uniformWeek("08:00", "21:00"),
    bathrooms: [
      {
        label: "East entrance, past the flower stalls",
        usual: "market",
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { step_free_entry: "yes", accessible_stall: "yes", changing_table: "yes", gender_neutral: "no" },
        confirmedDaysAgo: 40,
        reviews: [
          { user: 0, overall: 3, clean: 3, body: "Convenient but needed attention by mid-afternoon.", daysAgo: 8, soap: "no" },
          { user: 3, overall: 4, clean: 8, daysAgo: 22 },
          { user: 4, overall: 3, clean: 5, daysAgo: 45 },
        ],
      },
    ],
  },
  {
    name: "Juniper Street Park Restroom",
    category: "park",
    lat: 45.516,
    lng: -122.679,
    hours: null,
    bathrooms: [
      {
        instructions: "Small brick building beside the playground. Doors are not locked.",
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { step_free_entry: "yes" },
        confirmedDaysAgo: 60,
      },
    ],
  },
  {
    name: "Coppergate Station Restrooms",
    category: "transit",
    lat: 45.5265,
    lng: -122.677,
    address: "Coppergate Station concourse",
    hours: uniformWeek("00:00", "24:00"),
    bathrooms: [
      {
        label: "Main concourse, platform 1 side",
        usual: "commute",
        indoor: { floor: "Main concourse", zone: "Platform 1 side" },
        instructions: "Coin and card turnstile next to the ticket machines.",
        access: "public",
        purchase: "no",
        fee: { status: "paid", amountMinor: 50, currency: "USD", note: "Posted sign at the turnstile, reported by a contributor" },
        method: "no_code",
        amenities: { step_free_entry: "yes", accessible_stall: "yes", grab_bars: "yes", changing_table: "yes" },
        confirmedDaysAgo: 15,
        reviews: [
          { user: 4, overall: 4, clean: 8, body: "Worth the fee. Attendant on site during the day.", daysAgo: 15 },
          { user: 1, overall: 4, clean: 10, daysAgo: 33 },
        ],
      },
    ],
  },
  {
    name: "Brick & Bramble Bakery",
    category: "cafe",
    lat: 45.5205,
    lng: -122.6745,
    address: "230 Bramble Lane",
    hours: week(["06:30", "15:00"], ["07:00", "15:00"], null),
    bathrooms: [
      {
        instructions: "Down the short hallway beside the coffee bar.",
        access: "customers_only",
        purchase: "yes",
        fee: { status: "free" },
        method: "code",
        code: { value: "7314", submittedDaysAgo: 40, workedBy: [0], failedBy: [{ user: 2, daysAgo: 3 }, { user: 3, daysAgo: 1 }] },
        amenities: { accessible_stall: "no", step_free_entry: "no" },
        confirmedDaysAgo: 40,
        reviews: [{ user: 0, overall: 4, clean: 8, body: "Tidy and well stocked.", daysAgo: 38 }],
      },
    ],
  },
  {
    name: "Halvorsen Books",
    category: "store",
    lat: 45.5175,
    lng: -122.685,
    address: "12 Folio Court",
    hours: week(["10:00", "19:00"], ["10:00", "19:00"], ["11:00", "17:00"]),
    bathrooms: [
      {
        instructions: "Ask at the register — staff will unlock the staff hallway door for you.",
        access: "permission_required",
        purchase: "unknown",
        fee: { status: "free" },
        method: "ask_staff",
        confirmedDaysAgo: 25,
        reviews: [{ user: 4, overall: 4, body: "Staff were friendly about it.", daysAgo: 25 }],
      },
    ],
  },
  {
    name: "Tidewater Taproom",
    category: "bar",
    lat: 45.5222,
    lng: -122.6712,
    address: "905 Tidewater Avenue",
    hours: uniformWeek("16:00", "02:00"),
    bathrooms: [
      {
        instructions: "Downstairs at the back. Keypad on the stairwell door.",
        access: "customers_only",
        purchase: "yes",
        fee: { status: "free" },
        method: "code",
        code: { value: "2580*", submittedDaysAgo: 75, workedBy: [3] },
        amenities: { step_free_entry: "no", elevator_access: "no", gender_neutral: "yes" },
        confirmedDaysAgo: 75,
        reviews: [{ user: 3, overall: 2, clean: 3, body: "Stairs only and it was a mess late on a Friday.", daysAgo: 70 }],
      },
    ],
  },
  {
    name: "Riverside Esplanade Comfort Station",
    category: "standalone",
    lat: 45.518,
    lng: -122.672,
    hours: uniformWeek("06:00", "22:00"),
    bathrooms: [
      {
        instructions: "On the esplanade path, just north of the fountain.",
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { step_free_entry: "yes", single_user: "yes", gender_neutral: "yes" },
        confirmedDaysAgo: 10,
        reviews: [
          { user: 2, overall: 4, clean: 5, body: "Basic but reliable. Good to know about on a run.", daysAgo: 10 },
          { user: 0, overall: 5, clean: 10, daysAgo: 18 },
          { user: 4, overall: 4, clean: 8, daysAgo: 26, soap: "yes" },
          { user: 1, overall: 3, clean: 5, daysAgo: 50 },
        ],
      },
    ],
  },
  {
    name: "Fernhollow Community Center",
    category: "community_center",
    lat: 45.514,
    lng: -122.686,
    address: "300 Fernhollow Road",
    hours: week(["08:00", "21:00"], ["09:00", "17:00"], null),
    bathrooms: [
      {
        label: "Lobby, left of the gym doors",
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "code",
        amenities: { accessible_stall: "yes" },
        confirmedDaysAgo: 30,
        reviews: [{ user: 2, overall: 3, body: "Has a keypad now — didn't catch the code, ask at the desk.", daysAgo: 6 }],
      },
    ],
  },
  {
    name: "Meridian Plaza Food Court",
    category: "shopping_center",
    lat: 45.5185,
    lng: -122.6795,
    address: "Meridian Plaza, lower level",
    hours: week(["09:00", "20:00"], ["10:00", "20:00"], ["11:00", "18:00"]),
    bathrooms: [
      {
        label: "Lower level, behind the noodle counter",
        usual: "lunch",
        indoor: {
          floor: "Lower level",
          zone: "Food court",
          entrance: "Main doors on Meridian Ave",
          steps: ["Take the escalator down to the lower level", "Walk through the food court toward the noodle counter", "Hallway on the left just past it"],
        },
        access: "public",
        purchase: "no",
        fee: { status: "free" },
        method: "no_code",
        amenities: { changing_table: "yes", gender_neutral: "no", step_free_entry: "yes", elevator_access: "yes" },
        confirmedDaysAgo: 3,
        reviews: [
          { user: 1, overall: 3, clean: 5, daysAgo: 3 },
          { user: 3, overall: 4, clean: 8, body: "Family room with a changing table at the end.", daysAgo: 14 },
        ],
      },
    ],
  },
  {
    name: "Pinecone Coffee Roasters",
    category: "cafe",
    lat: 45.5255,
    lng: -122.6835,
    address: "51 Roastery Row",
    hours: week(["06:00", "17:00"], ["07:00", "17:00"], ["07:00", "17:00"]),
    bathrooms: [
      {
        access: "customers_only",
        purchase: "yes",
        fee: { status: "free" },
        method: "code",
        code: { value: "A1B2", submittedDaysAgo: 3 },
        confirmedDaysAgo: 3,
      },
    ],
  },
  {
    name: "Old Mill Gallery",
    category: "museum",
    lat: 45.515,
    lng: -122.674,
    address: "8 Millrace Street",
    hours: null,
    bathrooms: [{ access: "unknown", purchase: "unknown", method: "unknown", confirmedDaysAgo: 120 }],
  },
  {
    name: "Ashgrove Hotel",
    category: "hotel",
    lat: 45.5212,
    lng: -122.688,
    address: "600 Ashgrove Boulevard",
    hours: uniformWeek("00:00", "24:00"),
    bathrooms: [
      {
        label: "Lobby, beside the elevators",
        indoor: { floor: "Lobby" },
        instructions: "Check with the front desk first.",
        access: "permission_required",
        purchase: "no",
        fee: { status: "free" },
        method: "ask_staff",
        amenities: { step_free_entry: "yes", accessible_stall: "yes" },
        confirmedDaysAgo: 50,
      },
    ],
  },
];

const SAMPLE_PEOPLE = ["Rowan", "Imani", "Teo", "Mara", "Jules"];

export const DEMO_PERSONAS = {
  member: { id: "demomember01", displayName: "Demo member", role: "member" as const },
  moderator: { id: "demomoderat1", displayName: "Demo moderator", role: "moderator" as const },
};

function daysAgo(n: number, hourOffset = 0): string {
  return new Date(now().getTime() - n * 86_400_000 - hourOffset * 3_600_000).toISOString();
}

export async function seedSampleData() {
  await tx(async () => {
    const ins = run;
    const created = daysAgo(200);
    const people: string[] = [];
    for (const [i, name] of SAMPLE_PEOPLE.entries()) {
      const id = `sampleuser0${i}`;
      await ins(
        "INSERT INTO users (id, display_name, avatar_hue, role, is_demo, is_sample, created_at, updated_at) VALUES (?, ?, ?, 'member', 1, 1, ?, ?)",
        id,
        name,
        (i * 67 + 20) % 360,
        created,
        created,
      );
      people.push(id);
    }
    for (const p of Object.values(DEMO_PERSONAS)) {
      await ins(
        "INSERT INTO users (id, display_name, avatar_hue, role, is_demo, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT DO NOTHING",
        p.id,
        p.displayName,
        p.role === "moderator" ? 280 : 150,
        p.role,
        created,
        created,
      );
    }

    for (const [vi, v] of VENUES.entries()) {
      const venueId = newId();
      const creator = people[vi % people.length];
      await ins(
        `INSERT INTO venues (id, name, name_norm, category, address_line, locality, region, country_code, lat, lng, timezone,
                             hours_json, hours_updated_at, is_sample, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Portland', 'OR', 'US', ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        venueId,
        v.name,
        normalizeName(v.name),
        v.category,
        v.address ?? null,
        v.lat,
        v.lng,
        TZ,
        v.hours ? JSON.stringify(v.hours) : null,
        v.hours ? daysAgo(30) : null,
        creator,
        created,
        created,
      );
      for (const [bi, b] of v.bathrooms.entries()) {
        const id = newId();
        const lat = v.lat + bi * 0.00012;
        const lng = v.lng + bi * 0.00008;
        await ins(
          `INSERT INTO bathrooms (id, venue_id, label, label_norm, lat, lng, finding_instructions, floor, zone, entrance, steps_json,
                                  access_type, purchase_required,
                                  fee_status, fee_amount_minor, fee_currency, fee_note, access_method, hours_json, details_confirmed_at,
                                  is_sample, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          id,
          venueId,
          b.label ?? null,
          normalizeName(b.label ?? ""),
          lat,
          lng,
          b.instructions ?? null,
          b.indoor?.floor ?? null,
          b.indoor?.zone ?? null,
          b.indoor?.entrance ?? null,
          b.indoor?.steps?.length ? JSON.stringify(b.indoor.steps) : null,
          b.access,
          b.purchase,
          b.fee?.status ?? "unknown",
          b.fee?.amountMinor ?? null,
          b.fee?.currency ?? null,
          b.fee?.note ?? null,
          b.method,
          b.bathroomHours ? JSON.stringify(b.bathroomHours) : null,
          daysAgo(b.confirmedDaysAgo),
          creator,
          daysAgo(b.confirmedDaysAgo + 30),
          daysAgo(b.confirmedDaysAgo),
        );
        if (b.usual) {
          for (const r of usualRows(USUAL_PROFILES[b.usual])) {
            await ins(
              `INSERT INTO checkin_patterns (bathroom_id, dow, hour, reports, problems, wait_none, wait_short, wait_long)
               VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
              id,
              r.dow,
              r.hour,
              r.none + r.short + r.long,
              r.none,
              r.short,
              r.long,
            );
          }
        }
        for (const [amenity, value] of Object.entries(b.amenities ?? {})) {
          await ins(
            "INSERT INTO amenity_observations (id, bathroom_id, amenity, value, user_id, observed_at) VALUES (?, ?, ?, ?, ?, ?)",
            newId(),
            id,
            amenity,
            value,
            creator,
            daysAgo(b.confirmedDaysAgo),
          );
        }
        if (b.code) {
          const vid = newId();
          await ins(
            "INSERT INTO access_code_versions (id, bathroom_id, code, state, submitted_by, submitted_at) VALUES (?, ?, ?, 'current', ?, ?)",
            vid,
            id,
            b.code.value,
            creator,
            daysAgo(b.code.submittedDaysAgo),
          );
          for (const [k, u] of (b.code.workedBy ?? []).entries()) {
            if (people[u] === creator) continue;
            const at = daysAgo(Math.max(0, b.code!.submittedDaysAgo - 1 - k * 3), 2);
            const when = k === 0 && b.code!.submittedDaysAgo < 20 ? daysAgo(0, 3) : at;
            await ins(
              "INSERT INTO code_verifications (id, code_version_id, user_id, outcome, created_at, updated_at) VALUES (?, ?, ?, 'worked', ?, ?)",
              newId(),
              vid,
              people[u],
              when,
              when,
            );
          }
          for (const f of b.code.failedBy ?? []) {
            if (people[f.user] === creator) continue;
            await ins(
              "INSERT INTO code_verifications (id, code_version_id, user_id, outcome, reason, created_at, updated_at) VALUES (?, ?, ?, 'failed', 'code_rejected', ?, ?)",
              newId(),
              vid,
              people[f.user],
              daysAgo(f.daysAgo),
              daysAgo(f.daysAgo),
            );
          }
        }
        for (const r of b.reviews ?? []) {
          const at = daysAgo(r.daysAgo);
          await ins(
            `INSERT INTO reviews (id, bathroom_id, user_id, overall, cleanliness, body, visit_date, obs_soap, obs_paper, is_sample, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
            newId(),
            id,
            people[r.user],
            r.overall,
            r.clean ?? null,
            r.body ?? null,
            at.slice(0, 10),
            r.soap ?? null,
            r.paper ?? null,
            at,
            at,
          );
        }
      }
    }
    await seedNeedZones();
  });
}

/**
 * Sample "looked here" counts so the demo's need-zone layer has something to
 * show: people per square over 28 days, and one square busier than usual now.
 */
const SAMPLE_NEED: { lat: number; lng: number; people: number; surgeNow?: number }[] = [
  { lat: 45.5215, lng: -122.688, people: 150 },
  { lat: 45.515, lng: -122.684, people: 60 },
  { lat: 45.5296, lng: -122.6862, people: 16 },
  { lat: 45.5265, lng: -122.677, people: 90, surgeNow: 14 },
];

async function seedNeedZones() {
  const today = dayIndex(now());
  const hour = hourIndex(now());
  for (const spot of SAMPLE_NEED) {
    const { x, y } = tileOf(spot, STORE_ZOOM);
    for (let i = 0; i < 28; i++) {
      const visitors = Math.floor(spot.people / 28) + (i < spot.people % 28 ? 1 : 0);
      if (visitors) await run("INSERT INTO need_daily (x, y, day, visitors) VALUES (?::int, ?::int, ?::int, ?::int)", x, y, today - i, visitors);
    }
    if (spot.surgeNow) {
      await run("INSERT INTO need_hourly (x, y, hour, visitors) VALUES (?::int, ?::int, ?::int, ?::int)", x, y, hour, spot.surgeNow);
      for (let d = 1; d <= 7; d++) await run("INSERT INTO need_hourly (x, y, hour, visitors) VALUES (?::int, ?::int, ?::int, 1)", x, y, hour - d * 24);
    }
  }
}

/** Wipe every table and reseed. Refuses to run outside demo mode. */
export async function resetDemoData() {
  if (getConfig().mode !== "demo") throw new Error("Demo reset is only available in demo mode.");
  await tx(async () => {
    for (const table of [
      "status_checkins",
      "checkin_patterns",
      "need_daily",
      "need_hourly",
      "need_seen",
      "need_salts",
      "moderation_actions",
      "reports",
      "edit_suggestions",
      "saved_bathrooms",
      "reviews",
      "amenity_observations",
      "code_verifications",
      "access_code_versions",
      "bathrooms",
      "venues",
      "sessions",
      "users",
      "rate_limits",
    ]) {
      await run(`DELETE FROM ${table}`);
    }
  });
  await seedSampleData();
}

/** In demo mode, seed an empty database on first use. Connected mode is never auto-seeded. */
export async function ensureDemoSeeded() {
  if (getConfig().mode !== "demo") return;
  const row = await one<{ n: number }>("SELECT COUNT(*) n FROM venues");
  if (!row?.n) await seedSampleData();
}
