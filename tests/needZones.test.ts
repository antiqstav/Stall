import { beforeEach, describe, expect, it } from "vitest";
import { all, freshDb, makeUser, req, baseBathroom } from "./helpers";
import * as Bathrooms from "@/app/api/bathrooms/route";
import * as Ping from "@/app/api/needs/ping/route";
import * as Tile from "@/app/api/needs/[z]/[x]/[y]/route";
import {
  cellZoomFor,
  dayIndex,
  fetchTilesFor,
  isSurge,
  needLevel,
  NEED,
  scoreCells,
  STORE_ZOOM,
  surgeWindow,
  tileBBox,
  tileOf,
} from "@/domain/needZones";
import { setClockForTests } from "@/server/db";
import { forgetSaltForTests, maybeSweep, recordLook, resetSweepForTests } from "@/server/repos/needs";

const none = {} as never;
const SPOT = { lat: 40.7128, lng: -74.006 };
const T0 = new Date("2026-12-02T17:00:00Z");

describe("need zones: grid and scoring", () => {
  it("maps points to tiles and back", () => {
    const t = tileOf(SPOT, 16);
    expect(t).toEqual({ x: 19295, y: 24640 });
    const b = tileBBox(16, t.x, t.y);
    expect(SPOT.lat).toBeLessThan(b.north);
    expect(SPOT.lat).toBeGreaterThan(b.south);
    expect(SPOT.lng).toBeGreaterThan(b.west);
    expect(SPOT.lng).toBeLessThan(b.east);
    // A parent tile is the child's coordinates shifted.
    expect(tileOf(SPOT, 12)).toEqual({ x: t.x >> 4, y: t.y >> 4 });
  });

  it("picks square sizes and fetch tiles by map zoom", () => {
    expect([10, 12, 13, 14, 17].map(cellZoomFor)).toEqual([14, 14, 15, 16, 16]);
    expect(fetchTilesFor({ west: -74.01, south: 40.71, east: -74.0, north: 40.72 }, 11)).toEqual([]);
    const tiles = fetchTilesFor({ west: -74.01, south: 40.71, east: -74.0, north: 40.72 }, 15);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every((t) => t.z === 12)).toBe(true);
  });

  it("needs enough people, and weighs listings nearby", () => {
    expect(needLevel(NEED.minPeople - 1, 0)).toBeNull();
    expect(needLevel(10, 0)).toBe(1);
    expect(needLevel(60, 0)).toBe(2);
    expect(needLevel(100, 0)).toBe(3);
    expect(needLevel(100, 2)).toBe(2);
    expect(needLevel(15, 1)).toBeNull();

    const cells = scoreCells(
      16,
      [
        { x: 5, y: 5, people: 40 },
        { x: 9, y: 9, people: 40 },
        { x: 1, y: 1, people: 9 },
      ],
      [],
      // Two public bathrooms next to (5,5): supply 1 for it, 0 for (9,9).
      [{ x: 6, y: 5, weight: 2 }],
    );
    expect(cells).toEqual([
      { z: 16, x: 5, y: 5, level: 1, surge: false },
      { z: 16, x: 9, y: 9, level: 2, surge: false },
    ]);
    const crowded = scoreCells(16, [{ x: 5, y: 5, people: 40 }], [], [{ x: 5, y: 5, weight: 4 }]);
    expect(crowded).toEqual([]);
  });

  it("calls a surge only well above the usual, and never for a handful of people", () => {
    expect(isSurge(7, 0)).toBe(false);
    expect(isSurge(8, 0)).toBe(true);
    expect(isSurge(8, 7 * 2)).toBe(false); // usual 2 → needs 9
    expect(isSurge(9, 7 * 2)).toBe(true);
    expect(surgeWindow(new Date("2026-12-02T00:30:00Z")).hoursOfDay).toEqual([23, 0]);
  });
});

describe("need zones: counting and tiles", () => {
  beforeEach(async () => {
    await freshDb();
    forgetSaltForTests();
    resetSweepForTests();
    setClockForTests(() => T0);
  });

  const ping = (body: unknown, headers: Record<string, string> = {}) =>
    Ping.POST(req("/api/needs/ping", { method: "POST", body, headers: { "x-forwarded-for": "203.0.113.9", "user-agent": "Mozilla/5.0", ...headers } }), none);

  it("counts a person once per square per day, and stores no coordinates or IPs", async () => {
    expect((await ping(SPOT)).status).toBe(200);
    await ping(SPOT);
    await ping({ lat: SPOT.lat + 0.0001, lng: SPOT.lng }); // same square
    await ping(SPOT, { "x-forwarded-for": "198.51.100.4" }); // someone else
    const daily = await all<{ x: number; y: number; day: number; visitors: number }>("SELECT * FROM need_daily");
    const t = tileOf(SPOT, STORE_ZOOM);
    expect(daily.map((r) => [Number(r.x), Number(r.y), Number(r.day), Number(r.visitors)])).toEqual([[t.x, t.y, dayIndex(T0), 2]]);
    expect(await all("SELECT * FROM need_hourly")).toHaveLength(1);

    const seen = await all<{ k: string }>("SELECT k FROM need_seen");
    expect(seen).toHaveLength(2);
    const dump = JSON.stringify([seen, daily, await all("SELECT * FROM need_hourly")]);
    expect(dump).not.toContain("203.0.113.9");
    expect(dump).not.toContain("40.71");
  });

  it("skips Global Privacy Control, Do Not Track and bots, with the same answer", async () => {
    for (const h of [{ "sec-gpc": "1" }, { dnt: "1" }, { "user-agent": "Googlebot/2.1" }] as Record<string, string>[]) {
      const res = await ping(SPOT, h);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(await all("SELECT * FROM need_daily")).toHaveLength(0);
    expect((await ping({ lat: 95, lng: 0 })).status).toBe(400);
  });

  it("forgets the salt and who was seen the next day, and old counts later", async () => {
    await recordLook(SPOT, "a");
    const next = new Date(T0.getTime() + 86_400_000);
    await maybeSweep(next, true);
    expect(await all("SELECT * FROM need_salts")).toHaveLength(0);
    expect(await all("SELECT * FROM need_seen")).toHaveLength(0);
    expect(await all("SELECT * FROM need_daily")).toHaveLength(1);
    // A new salt: the same person counts again on a new day.
    expect(await recordLook(SPOT, "a", next)).toBe(true);
    await maybeSweep(new Date(T0.getTime() + 40 * 86_400_000), true);
    expect(await all("SELECT * FROM need_daily")).toHaveLength(0);
    expect(await all("SELECT * FROM need_hourly")).toHaveLength(0);
  });

  const ctx = (p: { z: string; x: string; y: string }) => ({ params: Promise.resolve(p) });
  const tileFor = async (p = SPOT, z = 12) => {
    const t = tileOf(p, z);
    const params = { z: String(z), x: String(t.x), y: String(t.y) };
    return Tile.GET(req(`/api/needs/${z}/${t.x}/${t.y}`), ctx(params));
  };

  it("shows a square once enough people looked, hides it when listings cover it, and flags surges", async () => {
    // 12 people over the past days, at other hours: some need, no surge.
    for (let i = 0; i < 12; i++) await recordLook(SPOT, `p${i}`, new Date(T0.getTime() - (i + 1) * 86_400_000 - 5 * 3_600_000));
    const res = await tileFor();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    let body = await res.json();
    const t16 = tileOf(SPOT, 16);
    expect(body.cellZoom).toBe(16);
    expect(body.cells).toEqual([{ z: 16, x: t16.x, y: t16.y, level: 1, surge: false }]);

    // 9 more people right now: a surge.
    for (let i = 0; i < 9; i++) await recordLook(SPOT, `now${i}`, T0);
    body = await (await tileFor()).json();
    expect(body.cells[0]).toMatchObject({ level: 1, surge: true });

    // Public bathrooms in the square bring need below "some" (21 people ÷ (1 + 2) < 10).
    const u = await makeUser();
    for (const name of ["Test Café", "Corner Deli"])
      await Bathrooms.POST(
        req("/api/bathrooms", { method: "POST", cookie: u.cookie, body: baseBathroom({ venue: { name, category: "cafe", ...SPOT, timezone: "America/New_York" }, bathroom: { accessMethod: "no_code", accessType: "public" } }) }),
        none,
      );
    expect(await all("SELECT id FROM bathrooms WHERE listing_status = 'active'")).toHaveLength(2);
    body = await (await tileFor()).json();
    expect(body.cells[0]).toMatchObject({ level: null, surge: true });

    // Zoomed out, child squares are summed.
    body = await (await tileFor(SPOT, 10)).json();
    expect(body.cellZoom).toBe(14);
    expect(body.cells).toHaveLength(1);
  });

  it("returns nothing below the privacy floor, and rejects odd tiles", async () => {
    for (let i = 0; i < NEED.minPeople - 1; i++) await recordLook(SPOT, `p${i}`, T0);
    expect((await (await tileFor()).json()).cells).toEqual([]);
    expect((await Tile.GET(req("/api/needs/16/1/1"), ctx({ z: "16", x: "1", y: "1" }))).status).toBe(400);
    expect((await Tile.GET(req("/api/needs/12/9999/1"), ctx({ z: "12", x: "9999", y: "1" }))).status).toBe(400);
  });
});
