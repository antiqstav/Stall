import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { bestNearbyScore, cleanlinessEstimate, cleanlinessWord, parseSort, CLEAN_PRIOR_MEAN } from "@/domain/ranking";
import { reviewSchema } from "@/domain/validation";
import { migrate } from "@/server/db";
import { MIGRATIONS } from "@/server/migrations";
import * as Bathrooms from "@/app/api/bathrooms/route";
import * as Review from "@/app/api/bathrooms/[id]/review/route";
import { baseBathroom, ctx, freshDb, makeUser, req } from "./helpers";

const none = { params: Promise.resolve({}) };
const body = async (r: Response) => r.json();
const today = new Date().toISOString().slice(0, 10);

describe("cleanliness rules", () => {
  it("accepts 0–10 whole numbers only", () => {
    const s = reviewSchema(today);
    const base = { overall: 4, visitDate: today, observations: {} };
    expect(s.safeParse({ ...base, cleanliness: 0 }).success).toBe(true);
    expect(s.safeParse({ ...base, cleanliness: 10 }).success).toBe(true);
    expect(s.safeParse({ ...base, cleanliness: null }).success).toBe(true);
    expect(s.safeParse({ ...base, cleanliness: 11 }).success).toBe(false);
    expect(s.safeParse({ ...base, cleanliness: -1 }).success).toBe(false);
    expect(s.safeParse({ ...base, cleanliness: 7.5 }).success).toBe(false);
  });

  it("unrated places sit at the neutral prior; one review can't jump the queue", () => {
    expect(cleanlinessEstimate(0, 0)).toBe(CLEAN_PRIOR_MEAN);
    const oneTen = cleanlinessEstimate(10, 1);
    const manyNines = cleanlinessEstimate(9 * 8, 8);
    expect(manyNines).toBeGreaterThan(oneTen);
    expect(cleanlinessWord(9.5)).toBe("Spotless");
    expect(cleanlinessWord(1)).toBe("Dirty");
  });

  it("closest & cleanest: 2 points cleaner beats ~250 m extra, but not 1 km", () => {
    const dirtyHere = bestNearbyScore(0, 4);
    expect(bestNearbyScore(250, 6)).toBeGreaterThan(dirtyHere);
    expect(bestNearbyScore(1000, 6)).toBeLessThan(dirtyHere);
  });

  it("defaults to the combined sort", () => {
    expect(parseSort(null)).toBe("best");
    expect(parseSort("rating")).toBe("rating");
    expect(parseSort("nonsense")).toBe("best");
  });
});

describe("cleanliness migration", () => {
  it("rescales existing 1–5 values onto 0–10", () => {
    const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    db.exec("CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    db.exec(MIGRATIONS[0].sql);
    db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(MIGRATIONS[0].id, "x");
    const ins = db.prepare(
      "INSERT INTO reviews (id, bathroom_id, user_id, overall, cleanliness, visit_date, created_at, updated_at) VALUES (?, 'b', ?, 4, ?, '2026-01-01', 'x', 'x')",
    );
    [1, 2, 3, 4, 5, null].forEach((c, i) => ins.run(`r${i}`, `u${i}`, c));
    migrate(db);
    const got = (db.prepare("SELECT cleanliness c FROM reviews ORDER BY id").all() as { c: number | null }[]).map((r) => r.c);
    expect(got).toEqual([0, 3, 5, 8, 10, null]);
    expect(() => db.prepare("UPDATE reviews SET cleanliness = 11 WHERE id = 'r0'").run()).toThrow();
  });
});

describe("cleanliness through the API", () => {
  beforeEach(() => {
    freshDb();
  });

  it("averages cleanliness and ranks a cleaner place just up the street first", async () => {
    const u = makeUser();
    const mk = async (name: string, lat: number) =>
      (await body(await Bathrooms.POST(req("/api/bathrooms", { method: "POST", cookie: u.cookie, body: baseBathroom({ venue: { name, category: "cafe", lat, lng: -74.006, timezone: "America/New_York" } }) }), none))).bathroom.id as string;
    const near = await mk("Corner Deli", 40.7128);
    const further = await mk("Library Annex", 40.7146); // ~200 m north
    const rate = (cookie: string, id: string, cleanliness: number) =>
      Review.PUT(req("/x", { method: "PUT", cookie, body: { overall: 3, cleanliness, visitDate: today } }), ctx(id));
    const v = makeUser("Visitor");
    await rate(u.cookie, near, 1);
    await rate(v.cookie, near, 2);
    await rate(u.cookie, further, 10);
    const last = await body(await rate(v.cookie, further, 9));
    expect(last.rating).toMatchObject({ cleanlinessAverage: 9.5, cleanlinessCount: 2 });
    expect((await rate(u.cookie, near, 11)).status).toBe(400);

    const bbox = "-74.02,40.7028,-73.992,40.7228"; // centered on the deli
    const nearest = await body(await Bathrooms.GET(req(`/api/bathrooms?bbox=${bbox}&sort=distance`), none));
    expect(nearest.results.map((r: { id: string }) => r.id)).toEqual([near, further]);
    const best = await body(await Bathrooms.GET(req(`/api/bathrooms?bbox=${bbox}`), none));
    expect(best.results.map((r: { id: string }) => r.id)).toEqual([further, near]);
  });
});
