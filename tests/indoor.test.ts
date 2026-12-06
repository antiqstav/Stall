import { describe, expect, it } from "vitest";
import { compareFloors, floorRank, groupByFloor, hasIndoor, indoorLine, parseSteps, EMPTY_INDOOR } from "@/domain/indoor";
import { indoorSchema } from "@/domain/validation";

describe("indoor directions", () => {
  it("joins floor and area for cards", () => {
    expect(indoorLine("Level 2", "East wing")).toBe("Level 2 · East wing");
    expect(indoorLine(null, "Food court")).toBe("Food court");
    expect(indoorLine(" ", null)).toBeNull();
  });

  it("places common floor names from the lowest up", () => {
    expect(floorRank("B2")).toBe(-2);
    expect(floorRank("Basement")).toBe(-1);
    expect(floorRank("Lower level")).toBe(-1);
    expect(floorRank("Ground floor")).toBe(0);
    expect(floorRank("Lobby")).toBe(0);
    expect(floorRank("Mezzanine")).toBe(0.5);
    expect(floorRank("Level 2")).toBe(2);
    expect(floorRank("3rd floor")).toBe(3);
    expect(floorRank("L4")).toBe(4);
    expect(floorRank("Food court")).toBeNull();
    expect(floorRank(null)).toBeNull();
  });

  it("orders floors it knows first, then the rest by name, then no floor", () => {
    const floors = ["Level 2", null, "Food court", "Ground", "B1", "Level 10", "Atrium"];
    expect([...floors].sort(compareFloors)).toEqual(["B1", "Ground", "Level 2", "Level 10", "Atrium", "Food court", null]);
  });

  it("groups bathrooms by floor, ignoring case and spacing", () => {
    const items = [
      { id: "a", floor: "Level 2" },
      { id: "b", floor: null },
      { id: "c", floor: "level  2" },
      { id: "d", floor: "Ground" },
    ];
    const groups = groupByFloor(items, (i) => i.floor);
    expect(groups.map((g) => [g.floor, g.items.map((i) => i.id)])).toEqual([
      ["Ground", ["d"]],
      ["Level 2", ["a", "c"]],
      [null, ["b"]],
    ]);
  });

  it("reads stored steps defensively", () => {
    expect(parseSteps('["Up the stairs","Left"]')).toEqual(["Up the stairs", "Left"]);
    expect(parseSteps("not json")).toEqual([]);
    expect(parseSteps('{"a":1}')).toEqual([]);
    expect(parseSteps(null)).toEqual([]);
    expect(hasIndoor(EMPTY_INDOOR)).toBe(false);
    expect(hasIndoor({ ...EMPTY_INDOOR, steps: ["x"] })).toBe(true);
  });

  it("validates input: trims, drops blank steps, and caps lengths", () => {
    const ok = indoorSchema.parse({ floor: "  Level   2 ", zone: "", steps: ["  Escalator up ", "", "Left"] });
    expect(ok).toEqual({ floor: "Level 2", zone: null, steps: ["Escalator up", "Left"] });
    expect(indoorSchema.safeParse({ steps: Array(9).fill("x") }).success).toBe(false);
    expect(indoorSchema.safeParse({ steps: ["x".repeat(141)] }).success).toBe(false);
    expect(indoorSchema.safeParse({ floor: "x".repeat(41) }).success).toBe(false);
  });
});
