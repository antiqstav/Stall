import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safeNext";

const O = "http://localhost:3000";

describe("email link redirects (safeNext)", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNext("/b/abc-cafe", O)).toBe("/b/abc-cafe");
    expect(safeNext("/account/password", O)).toBe("/account/password");
  });

  it("unwraps the full callback URL that the email templates pass as next", () => {
    expect(safeNext(`${O}/auth/callback?next=/profile`, O)).toBe("/profile");
    expect(safeNext(`${O}/auth/callback?next=%2Fb%2Fabc`, O)).toBe("/b/abc");
    expect(safeNext(`${O}/auth/callback`, O)).toBe("/");
    expect(safeNext(`${O}/add`, O)).toBe("/add");
  });

  it("never redirects off-site or into a loop", () => {
    expect(safeNext("https://evil.example/phish", O)).toBe("/");
    expect(safeNext("https://evil.example/auth/callback?next=/profile", O)).toBe("/");
    expect(safeNext(`${O}/auth/callback?next=https://evil.example`, O)).toBe("/");
    expect(safeNext(`${O}/auth/callback?next=//evil.example`, O)).toBe("/");
    expect(safeNext("//evil.example", O)).toBe("/");
    expect(safeNext("/\\evil.example", O)).toBe("/");
    expect(safeNext("/auth/callback?next=/x", O)).toBe("/");
    expect(safeNext("javascript:alert(1)", O)).toBe("/");
    expect(safeNext(null, O)).toBe("/");
  });
});
