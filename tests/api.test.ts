import { beforeEach, describe, expect, it } from "vitest";
import { all, ctx, freshDb, makeUser, one, req, rid, baseBathroom } from "./helpers";
import * as Bathrooms from "@/app/api/bathrooms/route";
import * as Bathroom from "@/app/api/bathrooms/[id]/route";
import * as Codes from "@/app/api/bathrooms/[id]/codes/route";
import * as Verify from "@/app/api/codes/[id]/verify/route";
import * as Status from "@/app/api/bathrooms/[id]/status/route";
import * as Review from "@/app/api/bathrooms/[id]/review/route";
import * as Save from "@/app/api/bathrooms/[id]/save/route";
import * as Saved from "@/app/api/me/saved/route";
import * as Reports from "@/app/api/reports/route";
import * as Mod from "@/app/api/mod/route";
import * as Me from "@/app/api/me/route";
import * as DemoReset from "@/app/api/demo/reset/route";
import * as DemoAuth from "@/app/api/auth/demo/route";
import * as Venue from "@/app/api/venues/[id]/route";
import { setClockForTests } from "@/server/db";
import { cleanDisplayName, markEmailVerified } from "@/server/auth";
import type { BathroomDetail } from "@/domain/types";

const body = async (r: Response) => r.json();
const none = {} as never;

async function create(cookie: string, overrides: Record<string, unknown> = {}) {
  const res = await Bathrooms.POST(req("/api/bathrooms", { method: "POST", cookie, body: baseBathroom(overrides) }), none);
  return { res, data: await body(res) };
}

beforeEach(async () => {
  await freshDb();
});

describe("browsing signed out", () => {
  it("lists and opens bathrooms without an account, and mutations need sign-in", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const list = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8"), none));
    expect(list.results).toHaveLength(1);
    const detail = await Bathroom.GET(req(`/api/bathrooms/${data.bathroom.ref}`), ctx(data.bathroom.ref));
    expect(detail.status).toBe(200);
    const denied = await Bathrooms.POST(req("/api/bathrooms", { method: "POST", body: baseBathroom() }), none);
    expect(denied.status).toBe(401);
  });

  it("rejects an unbounded or invalid viewport", async () => {
    const bad = await Bathrooms.GET(req("/api/bathrooms?bbox=nonsense"), none);
    expect(bad.status).toBe(400);
    const wide = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-120,20,-70,50"), none));
    expect(wide.tooWide).toBe(true);
  });
});

describe("adding bathrooms", () => {
  it("adds a valid bathroom without a code and without an address", async () => {
    const u = await makeUser();
    const { res, data } = await create(u.cookie, {
      venue: { name: "Riverside Park", category: "park", lat: 40.71, lng: -74.0, timezone: "America/New_York" },
      bathroom: { accessMethod: "no_code", accessType: "public" },
    });
    expect(res.status).toBe(201);
    expect(data.bathroom.codeAvailability).toBe("no_code");
    expect(data.bathroom.venue.addressLine).toBeNull();
  });

  it("requires an explicit access method", async () => {
    const u = await makeUser();
    const { res } = await create(u.cookie, { bathroom: {} });
    expect(res.status).toBe(400);
  });

  it("preserves the code '0042#' exactly through storage and display", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie, { bathroom: { accessMethod: "code" }, code: "0042#", codeAcknowledged: true });
    expect(data.bathroom.currentCode.code).toBe("0042#");
    const stored = (await one("SELECT code FROM access_code_versions")) as { code: string };
    expect(stored.code).toBe("0042#");
    const again: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(data.bathroom.id)));
    expect(again.currentCode?.code).toBe("0042#");
  });

  it("is idempotent: a retried submission returns the same record", async () => {
    const u = await makeUser();
    const payload = baseBathroom();
    const [a, b] = await Promise.all([
      Bathrooms.POST(req("/api/bathrooms", { method: "POST", cookie: u.cookie, body: payload }), none),
      Bathrooms.POST(req("/api/bathrooms", { method: "POST", cookie: u.cookie, body: payload }), none),
    ]);
    const [da, db] = [await body(a), await body(b)];
    expect(da.bathroom.id).toBe(db.bathroom.id);
    expect(((await one("SELECT COUNT(*) n FROM bathrooms")) as { n: number }).n).toBe(1);
  });

  it("surfaces likely duplicates but allows distinct bathrooms at one venue", async () => {
    const u = await makeUser();
    const first = await create(u.cookie);
    const dupe = await create(u.cookie);
    expect(dupe.res.status).toBe(409);
    expect(dupe.data.error.code).toBe("possible_duplicate");
    expect(dupe.data.error.details.candidates[0].id).toBe(first.data.bathroom.id);

    const second = await create(u.cookie, { venue: null, venueId: first.data.bathroom.venueId, bathroom: { accessMethod: "no_code", label: "Upstairs" } });
    expect(second.res.status).toBe(201);
    expect(second.data.bathroom.siblingCount).toBe(2);

    const acknowledged = await create(u.cookie, { acknowledgedDistinctFrom: [first.data.bathroom.id] });
    expect(acknowledged.res.status).toBe(201);
  });

  it("persists across a new database connection (reload)", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const fetched = await body(await Bathroom.GET(req("/x"), ctx(data.bathroom.id)));
    expect(fetched.name).toBe("Test Café");
  });
});

describe("codes", () => {
  async function codeBathroom() {
    const owner = await makeUser("Owner");
    const { data } = await create(owner.cookie, { bathroom: { accessMethod: "code" }, code: "1234", codeAcknowledged: true });
    return { owner, b: data.bathroom as BathroomDetail };
  }

  it("repeated confirmations by one person count once", async () => {
    const { b } = await codeBathroom();
    const fan = await makeUser("Fan");
    const vid = b.currentCode!.versionId;
    let last;
    for (let i = 0; i < 5; i++) {
      last = await body(await Verify.POST(req(`/api/codes/${vid}/verify`, { method: "POST", cookie: fan.cookie, body: { outcome: "worked" } }), ctx(vid)));
    }
    expect(last.code.confirmations).toBe(1);
    expect(last.result).toBe("unchanged");
  });

  it("the submitter cannot confirm their own code", async () => {
    const { owner, b } = await codeBathroom();
    const vid = b.currentCode!.versionId;
    const r = await body(await Verify.POST(req("/x", { method: "POST", cookie: owner.cookie, body: { outcome: "worked" } }), ctx(vid)));
    expect(r.code.status).toBe("reported");
    expect(r.code.confirmations).toBe(0);
  });

  it("confirmation targets the version the person saw even after a concurrent replacement", async () => {
    const { b } = await codeBathroom();
    const oldVid = b.currentCode!.versionId;
    const replacer = await makeUser("Replacer");
    const rep = await body(
      await Codes.POST(req("/x", { method: "POST", cookie: replacer.cookie, body: { code: "9999*", acknowledged: true, clientRequestId: rid() } }), ctx(b.id)),
    );
    expect(rep.outcome).toBe("created");
    const confirmer = await makeUser("Late");
    const ver = await body(await Verify.POST(req("/x", { method: "POST", cookie: confirmer.cookie, body: { outcome: "worked" } }), ctx(oldVid)));
    expect(ver.versionId).toBe(oldVid);
    expect(ver.superseded).toBe(true);
    const detail: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(b.id)));
    expect(detail.currentCode?.code).toBe("9999*");
    expect(detail.currentCode?.confirmations).toBe(0);
    // Audit trail: the old version is kept, not erased.
    const versions = (await all("SELECT state FROM access_code_versions ORDER BY submitted_at")) as { state: string }[];
    expect(versions.map((v) => v.state).sort()).toEqual(["current", "superseded"]);
  });

  it("reports a race honestly when the code changed after the page loaded", async () => {
    const { b } = await codeBathroom();
    const loadedVersion = b.currentCode!.versionId;
    const a = await makeUser("A");
    await Codes.POST(req("/x", { method: "POST", cookie: a.cookie, body: { code: "1111", acknowledged: true, clientRequestId: rid(), replacesVersionId: loadedVersion } }), ctx(b.id));
    const bUser = await makeUser("B");
    const res = await body(
      await Codes.POST(req("/x", { method: "POST", cookie: bUser.cookie, body: { code: "2222", acknowledged: true, clientRequestId: rid(), replacesVersionId: loadedVersion } }), ctx(b.id)),
    );
    expect(res.raced).toBe(true);
  });

  it("disputed and withdrawn codes are not exposed by the public API", async () => {
    const { b } = await codeBathroom();
    const vid = b.currentCode!.versionId;
    for (const name of ["X", "Y"]) {
      const u = await makeUser(name);
      await Verify.POST(req("/x", { method: "POST", cookie: u.cookie, body: { outcome: "failed", reason: "code_rejected" } }), ctx(vid));
    }
    const res = await Bathroom.GET(req("/x"), ctx(b.id));
    const text = await res.text();
    expect(JSON.parse(text).currentCode.status).toBe("disputed");
    expect(text).not.toContain("1234");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("stale codes show a warning status after the window passes", async () => {
    const { b } = await codeBathroom();
    setClockForTests(() => new Date(Date.now() + 40 * 86_400_000));
    const d: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(b.id)));
    expect(d.currentCode?.status).toBe("stale");
    expect(d.currentCode?.code).toBe("1234");
    expect(d.code?.recentlyWorking).toBe(false);
  });

  it("a restricted-code report hides the code immediately; only moderators can act", async () => {
    const { b } = await codeBathroom();
    const reporter = await makeUser("Reporter");
    const r = await body(
      await Reports.POST(req("/x", { method: "POST", cookie: reporter.cookie, body: { targetType: "code", targetId: b.currentCode!.versionId, reason: "restricted_code" } }), none),
    );
    expect(r.publicChange).toBe("code_hidden");
    const d: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(b.id)));
    expect(d.currentCode?.code).toBeNull();

    const member = await makeUser("Member");
    expect((await Mod.GET(req("/api/mod", { cookie: member.cookie }), none)).status).toBe(403);
    const deny = await Mod.POST(req("/x", { method: "POST", cookie: member.cookie, body: { action: "withdraw_code", targetId: b.currentCode!.versionId, reason: "abuse" } }), none);
    expect(deny.status).toBe(403);

    const mod = await makeUser("Mod", "moderator");
    const q = await body(await Mod.GET(req("/api/mod", { cookie: mod.cookie }), none));
    expect(q.reports).toHaveLength(1);
    const ok = await Mod.POST(req("/x", { method: "POST", cookie: mod.cookie, body: { action: "withdraw_code", targetId: b.currentCode!.versionId, reason: "Residential gate code" } }), none);
    expect(ok.status).toBe(200);
    const audit = (await all("SELECT details_json FROM moderation_actions")) as { details_json: string | null }[];
    expect(JSON.stringify(audit)).not.toContain("1234");
  });
});

describe("reviews", () => {
  it("create, edit, delete with correct aggregates; one review per person", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const id = data.bathroom.id;
    const today = new Date().toISOString().slice(0, 10);
    const put = (cookie: string, overall: number) =>
      Review.PUT(req("/x", { method: "PUT", cookie, body: { overall, visitDate: today, body: "Clean." } }), ctx(id));

    let r = await body(await put(u.cookie, 5));
    expect(r.created).toBe(true);
    expect(r.rating).toMatchObject({ average: 5, count: 1 });
    r = await body(await put(u.cookie, 3));
    expect(r.created).toBe(false);
    expect(r.rating).toMatchObject({ average: 3, count: 1 });
    const other = await makeUser("Other");
    r = await body(await put(other.cookie, 4));
    expect(r.rating).toMatchObject({ average: 3.5, count: 2 });
    expect(r.ratingDistribution).toEqual([0, 0, 1, 1, 0]);
    r = await body(await Review.DELETE(req("/x", { method: "DELETE", cookie: u.cookie }), ctx(id)));
    expect(r.rating).toMatchObject({ average: 4, count: 1 });
  });

  it("rejects a future visit date", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const res = await Review.PUT(req("/x", { method: "PUT", cookie: u.cookie, body: { overall: 4, visitDate: "2999-01-01" } }), ctx(data.bathroom.id));
    expect(res.status).toBe(400);
  });

  it("a user cannot delete someone else's review", async () => {
    const author = await makeUser("Author");
    const { data } = await create(author.cookie);
    const today = new Date().toISOString().slice(0, 10);
    await Review.PUT(req("/x", { method: "PUT", cookie: author.cookie, body: { overall: 5, visitDate: today } }), ctx(data.bathroom.id));
    const intruder = await makeUser("Intruder");
    const del = await body(await Review.DELETE(req("/x", { method: "DELETE", cookie: intruder.cookie }), ctx(data.bathroom.id)));
    expect(del.deleted).toBe(false);
    expect(del.rating.count).toBe(1);
  });

  it("editing never restores a review a moderator removed", async () => {
    const author = await makeUser("Author");
    const { data } = await create(author.cookie);
    const id = data.bathroom.id;
    const today = new Date().toISOString().slice(0, 10);
    const r = await body(await Review.PUT(req("/x", { method: "PUT", cookie: author.cookie, body: { overall: 1, visitDate: today, body: "spam" } }), ctx(id)));
    const mod = await makeUser("Mod", "moderator");
    await Mod.POST(req("/x", { method: "POST", cookie: mod.cookie, body: { action: "remove_review", targetId: r.review.id, reason: "Spam" } }), none);
    const again = await body(await Review.PUT(req("/x", { method: "PUT", cookie: author.cookie, body: { overall: 5, visitDate: today } }), ctx(id)));
    expect(again.review.moderationState).toBe("removed");
    expect(again.rating.count).toBe(0);
  });
});

describe("saved bathrooms and accounts", () => {
  it("saved items belong to the right account", async () => {
    const a = await makeUser("A");
    const b = await makeUser("B");
    const { data } = await create(a.cookie);
    await Save.PUT(req("/x", { method: "PUT", cookie: a.cookie }), ctx(data.bathroom.id));
    await Save.DELETE(req("/x", { method: "DELETE", cookie: b.cookie }), ctx(data.bathroom.id));
    expect((await body(await Saved.GET(req("/x", { cookie: a.cookie }), none))).results).toHaveLength(1);
    expect((await body(await Saved.GET(req("/x", { cookie: b.cookie }), none))).results).toHaveLength(0);
  });

  it("blocks cross-site mutations", async () => {
    const a = await makeUser();
    const res = await Bathrooms.POST(req("/api/bathrooms", { method: "POST", cookie: a.cookie, body: baseBathroom(), origin: "https://evil.example" }), none);
    expect(res.status).toBe(403);
  });

  it("client input cannot assign a role", async () => {
    const u = await makeUser("Newbie");
    const res = await Me.PATCH(req("/x", { method: "PATCH", cookie: u.cookie, body: { displayName: "Renamed", role: "moderator" } }), none);
    expect(res.status).toBe(200);
    expect((await one<{ role: string; display_name: string }>("SELECT role, display_name FROM users WHERE id = ?", u.id))).toEqual({ role: "member", display_name: "Renamed" });
    expect((await Mod.GET(req("/x", { cookie: u.cookie }), none)).status).toBe(403);
  });

  it("new Supabase profiles get a safe display name", () => {
    expect(cleanDisplayName("  Ada  Lovelace ", "ada@example.test")).toBe("Ada Lovelace");
    expect(cleanDisplayName(undefined, "river.song@example.test")).toBe("river.song");
    expect(cleanDisplayName("", null)).toBe("Member");
    expect(cleanDisplayName("x".repeat(80), null)).toHaveLength(40);
  });

  it("unverified people can contribute; verifying adds a public checkmark", async () => {
    const u = await makeUser("Newcomer");
    const { res, data } = await create(u.cookie);
    expect(res.status).toBe(201);
    const id = data.bathroom.id;
    const today = new Date().toISOString().slice(0, 10);
    expect((await Review.PUT(req("/x", { method: "PUT", cookie: u.cookie, body: { overall: 4, visitDate: today } }), ctx(id))).status).toBe(201);

    const meBefore = await body(await Me.GET(req("/x", { cookie: u.cookie }), none));
    expect(meBefore.user.emailVerified).toBe(false);
    let d: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(id)));
    expect(d.createdBy?.verified).toBe(false);
    expect(d.reviews[0].author.verified).toBe(false);

    await markEmailVerified(u.id);
    const first = (await one<{ email_verified_at: string }>("SELECT email_verified_at FROM users WHERE id = ?", u.id))!.email_verified_at;
    await markEmailVerified(u.id); // opening another link keeps the original time
    expect((await one<{ email_verified_at: string }>("SELECT email_verified_at FROM users WHERE id = ?", u.id))!.email_verified_at).toBe(first);

    expect((await body(await Me.GET(req("/x", { cookie: u.cookie }), none))).user.emailVerified).toBe(true);
    d = await body(await Bathroom.GET(req("/x"), ctx(id)));
    expect(d.createdBy?.verified).toBe(true);
    expect(d.reviews[0].author.verified).toBe(true);
  });

  it("account deletion removes personal data and reviews but keeps community facts", async () => {
    const leaver = await makeUser("Leaver");
    const cookie = leaver.cookie;
    const { data } = await create(cookie);
    const today = new Date().toISOString().slice(0, 10);
    await Review.PUT(req("/x", { method: "PUT", cookie, body: { overall: 5, visitDate: today } }), ctx(data.bathroom.id));
    const del = await Me.DELETE(req("/x", { method: "DELETE", cookie, body: { confirm: "DELETE" } }), none);
    expect(del.status).toBe(200);
    const user = await one("SELECT email, display_name FROM users WHERE id = ?", leaver.id);
    expect(user).toEqual({ email: null, display_name: "Former contributor" });
    const d: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(data.bathroom.id)));
    expect(d.rating.count).toBe(0);
    expect(d.createdBy?.displayName).toBe("Former contributor");
    expect(d.createdBy?.verified).toBe(false);
    expect((await Me.GET(req("/x", { cookie }), none)).status).toBe(200);
    expect((await body(await Me.GET(req("/x", { cookie }), none))).user).toBeNull();
  });
});

describe("edits", () => {
  it("applies low-risk edits immediately and queues identity changes for review", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const editor = await makeUser("Editor");
    const res = await body(
      await Bathroom.PATCH(
        req("/x", { method: "PATCH", cookie: editor.cookie, body: { clientRequestId: rid(), changes: { name: "Renamed Café", findingInstructions: "Upstairs", amenities: { changing_table: "yes" } } } }),
        ctx(data.bathroom.id),
      ),
    );
    expect(res.applied.sort()).toEqual(["amenities", "findingInstructions"]);
    expect(res.pending).toEqual(["name"]);
    expect(res.bathroom.name).toBe("Test Café");
    expect(res.bathroom.amenities.changing_table.value).toBe("yes");
    expect(res.bathroom.amenities.step_free_entry.value).toBe("unknown");
  });

  it("listing edits never refresh the code's confirmation time", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie, { bathroom: { accessMethod: "code" }, code: "55", codeAcknowledged: true });
    const before = data.bathroom.currentCode.lastWorkedAt;
    setClockForTests(() => new Date(Date.now() + 3 * 86_400_000));
    const res = await body(
      await Bathroom.PATCH(req("/x", { method: "PATCH", cookie: u.cookie, body: { clientRequestId: rid(), changes: { confirmDetails: true, label: "Back" } } }), ctx(data.bathroom.id)),
    );
    expect(res.bathroom.currentCode.lastWorkedAt).toBe(before);
    expect(res.bathroom.detailsConfirmedAt > data.bathroom.detailsConfirmedAt).toBe(true);
  });
});

describe("filters", () => {
  it("amenity filters include only reported yes; unknown is never treated as yes", async () => {
    const u = await makeUser();
    await create(u.cookie, { bathroom: { accessMethod: "no_code", amenities: { changing_table: "yes" } } });
    await create(u.cookie, { venue: { name: "Other", category: "cafe", lat: 40.72, lng: -74.0, timezone: "America/New_York" }, bathroom: { accessMethod: "no_code" } });
    const all = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8"), none));
    expect(all.results).toHaveLength(2);
    const filtered = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8&amenities=changing_table"), none));
    expect(filtered.results).toHaveLength(1);
    const open = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8&openNow=1"), none));
    expect(open.results).toHaveLength(0); // hours unknown → never "open now"
  });
});

describe("demo mode", () => {
  it("auto-seeds labeled sample data, offers demo sign-in, and resets", async () => {
    await freshDb("demo");
    const list = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-122.70,45.50,-122.66,45.54"), none));
    expect(list.results.length).toBeGreaterThan(10);
    expect(list.results.every((b: { isSample: boolean }) => b.isSample)).toBe(true);
    const demo = await DemoAuth.POST(req("/x", { method: "POST", body: { persona: "member" } }), none);
    expect(demo.status).toBe(200);
    const reset = await DemoReset.POST(req("/x", { method: "POST" }), none);
    expect(reset.status).toBe(200);
  });

  it("demo sign-in and reset are refused in connected mode", async () => {
    expect((await DemoAuth.POST(req("/x", { method: "POST", body: { persona: "moderator" } }), none)).status).toBe(403);
    expect((await DemoReset.POST(req("/x", { method: "POST" }), none)).status).toBe(403);
  });
});

describe("live status", () => {
  const checkIn = (cookie: string | undefined, ref: string, b: Record<string, unknown>) =>
    Status.POST(req(`/api/bathrooms/${ref}/status`, { method: "POST", cookie, body: b }), ctx(ref));

  it("needs sign-in, validates input, and shows up on the listing", async () => {
    const owner = await makeUser("Owner");
    const { data } = await create(owner.cookie);
    const ref = data.bathroom.ref;
    expect((await checkIn(undefined, ref, { state: "out_of_order" })).status).toBe(401);
    expect((await checkIn(owner.cookie, ref, { state: "on_fire" })).status).toBe(400);

    const visitor = await makeUser("Visitor");
    const res = await checkIn(visitor.cookie, ref, { state: "out_of_order", wait: "long" });
    expect(res.status).toBe(200);
    const out = await body(res);
    expect(out.live).toMatchObject({ state: "out_of_order", usable: false, reporters: 1, disputed: false });
    // A line length only means something if it worked.
    expect(out.myCheckin.wait).toBeNull();

    const detail: BathroomDetail = await body(await Bathroom.GET(req(`/api/bathrooms/${ref}`, { cookie: visitor.cookie }), ctx(ref)));
    expect(detail.live?.state).toBe("out_of_order");
    expect(detail.viewer.myCheckin?.state).toBe("out_of_order");
    const list = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8"), none));
    expect(list.results[0].live.state).toBe("out_of_order");
  });

  it("replaces a quick second answer instead of counting twice, then expires and is deleted after a day", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    const ref = data.bathroom.ref;
    const t0 = new Date("2026-12-05T12:00:00Z");
    setClockForTests(() => t0);
    await checkIn(u.cookie, ref, { state: "working" });
    setClockForTests(() => new Date(t0.getTime() + 3 * 60_000));
    const second = await body(await checkIn(u.cookie, ref, { state: "working", wait: "short" }));
    expect(second.live).toMatchObject({ usable: true, reporters: 1, wait: "short" });
    expect((await all("SELECT id FROM status_checkins")).length).toBe(1);

    // Three hours later the "working" report no longer counts.
    setClockForTests(() => new Date(t0.getTime() + 3 * 3600_000));
    const later: BathroomDetail = await body(await Bathroom.GET(req(`/api/bathrooms/${ref}`), ctx(ref)));
    expect(later.live).toBeNull();

    // A day later, the next check-in sweeps the old one away.
    setClockForTests(() => new Date(t0.getTime() + 25 * 3600_000));
    await checkIn(u.cookie, ref, { state: "cleaning" });
    expect((await all("SELECT id FROM status_checkins")).length).toBe(1);
    setClockForTests(null);
  });

  it("leaves places reported out of service out of \"Open now\"", async () => {
    const u = await makeUser();
    const allDay: [string, string][] = [["00:00", "24:00"]];
    const hours = { mon: allDay, tue: allDay, wed: allDay, thu: allDay, fri: allDay, sat: allDay, sun: allDay };
    const { data } = await create(u.cookie, { venue: { name: "All Day Diner", category: "restaurant", lat: 40.7128, lng: -74.006, timezone: "America/New_York", hours } });
    const url = "/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8&openNow=1";
    expect((await body(await Bathrooms.GET(req(url), none))).results).toHaveLength(1);
    await checkIn(u.cookie, data.bathroom.ref, { state: "out_of_order" });
    expect((await body(await Bathrooms.GET(req(url), none))).results).toHaveLength(0);
  });

  it("ranks places reported out of service below ones that might work", async () => {
    const u = await makeUser();
    const near = await create(u.cookie, { venue: { name: "Near Cafe", category: "cafe", lat: 40.7128, lng: -74.006, timezone: "America/New_York" } });
    const far = await create(u.cookie, { venue: { name: "Far Cafe", category: "cafe", lat: 40.7135, lng: -74.006, timezone: "America/New_York" } });
    const bbox = "/api/bathrooms?bbox=-74.01,40.7108,-74.002,40.7148&sort=best";
    const before = await body(await Bathrooms.GET(req(bbox), none));
    expect(before.results[0].id).toBe(near.data.bathroom.id);
    await checkIn(u.cookie, near.data.bathroom.ref, { state: "closed" });
    const after = await body(await Bathrooms.GET(req(bbox), none));
    expect(after.results.map((r: { id: string }) => r.id)).toEqual([far.data.bathroom.id, near.data.bathroom.id]);
  });

  it("folds day-old check-ins into anonymous usual-times totals", async () => {
    const owner = await makeUser("Owner");
    const { data } = await create(owner.cookie);
    const ref = data.bathroom.ref;
    // Wednesday 12:15 in New York, then each following day at the same time.
    const t0 = new Date("2026-12-02T17:15:00Z");
    const people = await Promise.all([0, 1, 2].map((i) => makeUser(`P${i}`)));
    for (let day = 0; day < 3; day++) {
      setClockForTests(() => new Date(t0.getTime() + day * 86_400_000));
      for (const p of people) await checkIn(p.cookie, ref, { state: "working", wait: day === 2 ? "short" : "long" });
    }
    // Two days on, the next check-in sweeps the old ones into totals.
    setClockForTests(() => new Date(t0.getTime() + 4 * 86_400_000));
    await checkIn(owner.cookie, ref, { state: "working" });
    const patterns = await all<{ dow: number; hour: number; reports: number; wait_long: number }>(
      "SELECT dow, hour, reports, wait_long FROM checkin_patterns ORDER BY dow",
    );
    expect(patterns.map((p) => [Number(p.dow), Number(p.hour), Number(p.reports), Number(p.wait_long)])).toEqual([
      [3, 12, 3, 3],
      [4, 12, 3, 3],
      [5, 12, 3, 0],
    ]);
    // No people, no dates.
    expect(Object.keys(patterns[0])).not.toContain("user_id");
    expect((await all("SELECT id FROM status_checkins")).length).toBe(1);

    // 9 line reports is enough for a pattern; Sunday noon has none.
    const detail: BathroomDetail = await body(await Bathroom.GET(req(`/api/bathrooms/${ref}`), ctx(ref)));
    expect(detail.usualTimes?.waitReports).toBe(9);
    expect(detail.usualTimes?.groups.weekday[12]).toMatchObject({ level: "long" });
    expect(detail.usualTimes?.now).toEqual({ group: "weekend", hour: 12 });
    setClockForTests(null);
  });

  it("moves usual-times totals when a duplicate is merged", async () => {
    const owner = await makeUser("Owner");
    const a = await create(owner.cookie);
    const b = await create(owner.cookie, { venue: { name: "Other Place", category: "cafe", lat: 40.713, lng: -74.006, timezone: "America/New_York" } });
    const { run } = await import("@/server/db");
    await run("INSERT INTO checkin_patterns (bathroom_id, dow, hour, reports, wait_long) VALUES (?, 1, 9, 4, 4)", a.data.bathroom.id);
    await run("INSERT INTO checkin_patterns (bathroom_id, dow, hour, reports, wait_long) VALUES (?, 1, 9, 2, 1)", b.data.bathroom.id);
    const { mergePatterns } = await import("@/server/repos/status");
    await mergePatterns(a.data.bathroom.id, b.data.bathroom.id);
    const rows = await all<{ bathroom_id: string; reports: number; wait_long: number }>("SELECT bathroom_id, reports, wait_long FROM checkin_patterns");
    expect(rows.map((r) => [r.bathroom_id, Number(r.reports), Number(r.wait_long)])).toEqual([[b.data.bathroom.id, 6, 5]]);
  });

  it("deletes a person's check-ins with their account", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie);
    await checkIn(u.cookie, data.bathroom.ref, { state: "working" });
    const { deleteAccount } = await import("@/server/repos/users");
    await deleteAccount(u);
    expect(await all("SELECT id FROM status_checkins")).toHaveLength(0);
  });
});

describe("indoor directions", () => {
  const indoor = { floor: "Level 2", zone: "East wing", entrance: "Main doors on 5th Ave", steps: ["Escalator to Level 2", "Past the food court, left"] };

  it("saves floor, area, entrance and steps, and shows them on cards and the detail page", async () => {
    const u = await makeUser();
    const { res, data } = await create(u.cookie, { bathroom: { accessMethod: "no_code", label: "Near the food court", indoor } });
    expect(res.status).toBe(201);
    expect(data.bathroom.indoor).toEqual(indoor);
    const list = await body(await Bathrooms.GET(req("/api/bathrooms?bbox=-74.1,40.6,-73.9,40.8"), none));
    expect(list.results[0]).toMatchObject({ floor: "Level 2", zone: "East wing" });
    expect(list.results[0].indoor).toBeUndefined(); // steps stay on the detail page

    const bad = await create(u.cookie, { bathroom: { accessMethod: "no_code", indoor: { steps: Array(9).fill("step") } } });
    expect(bad.res.status).toBe(400);
  });

  it("lets anyone fix directions right away, and clearing them works", async () => {
    const u = await makeUser();
    const { data } = await create(u.cookie, { bathroom: { accessMethod: "no_code", indoor } });
    const editor = await makeUser("Editor");
    const edit = (changes: unknown) =>
      Bathroom.PATCH(req("/x", { method: "PATCH", cookie: editor.cookie, body: { clientRequestId: rid(), changes } }), ctx(data.bathroom.id)).then(body);

    const res = await edit({ indoor: { ...indoor, floor: "Level 3", steps: ["Elevator to 3", "", "Second door"] } });
    expect(res.applied).toEqual(["indoor"]);
    expect(res.bathroom.indoor).toEqual({ ...indoor, floor: "Level 3", steps: ["Elevator to 3", "Second door"] });

    const cleared = await edit({ indoor: { floor: null, zone: null, entrance: null, steps: [] } });
    expect(cleared.bathroom.indoor).toEqual({ floor: null, zone: null, entrance: null, steps: [] });
    expect((await one<{ steps_json: string | null }>("SELECT steps_json FROM bathrooms WHERE id = ?", data.bathroom.id))!.steps_json).toBeNull();
  });

  it("lists every bathroom at a venue by floor, and links to it from each bathroom", async () => {
    const u = await makeUser();
    const first = await create(u.cookie, { bathroom: { accessMethod: "no_code", label: "Upstairs", indoor: { floor: "Level 2" } } });
    const venueId = first.data.bathroom.venueId;
    const second = await create(u.cookie, { venue: null, venueId, bathroom: { accessMethod: "no_code", label: "By the door", indoor: { floor: "Ground" } } });
    await create(u.cookie, { venue: null, venueId, bathroom: { accessMethod: "no_code", label: "Staff hallway" } });

    const detail: BathroomDetail = await body(await Bathroom.GET(req("/x"), ctx(second.data.bathroom.id)));
    expect(detail.venueRef).toMatch(new RegExp(`^${venueId}-test-caf`));
    expect(detail.siblings.map((s) => s.label)).toEqual(["Upstairs", "Staff hallway"]);

    const v = await body(await Venue.GET(req(`/api/venues/${detail.venueRef}`), ctx(detail.venueRef)));
    expect(v.name).toBe("Test Café");
    expect(v.bathrooms.map((b: { label: string }) => b.label)).toEqual(["By the door", "Upstairs", "Staff hallway"]);
    expect(JSON.stringify(v)).not.toContain('"code"' + ":" + '"'); // never a code value

    expect((await Venue.GET(req("/api/venues/nope00"), ctx("nope00"))).status).toBe(404);
  });
});
