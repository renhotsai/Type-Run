import { describe, expect, it } from "vitest";
import { getTargets, parseMap, validateMap } from "../src/map";
import { createTestMap } from "../src/maps/testMap";

describe("test map", () => {
  it("passes validation", () => {
    const res = validateMap(createTestMap());
    expect(res.errors).toEqual([]);
  });
});

describe("getTargets", () => {
  const map = parseMap(["ABCDE", "FG#HI", "J.KLM"], { x: 2, y: 0 });

  it("returns left, forward, right only", () => {
    const t = getTargets(map, { x: 3, y: 0 }); // L
    expect(t.map((x) => [x.direction, x.tile.letter])).toEqual([
      ["left", "K"],
      ["forward", "H"],
      ["right", "M"],
    ]);
  });

  it("excludes gaps, blocked tiles and off-map columns", () => {
    expect(getTargets(map, { x: 2, y: 0 }).map((t) => t.direction)).toEqual(["right"]); // left gap, forward blocked
    expect(getTargets(map, { x: 0, y: 0 }).map((t) => t.direction)).toEqual(["forward"]); // col 1: no left; right gap
    expect(getTargets(map, { x: 4, y: 1 }).map((t) => t.direction)).toEqual(["left", "forward"]); // col 5: no right
    expect(getTargets(map, { x: 1, y: 2 }).map((t) => t.direction)).toEqual(["left", "right"]); // last row: no forward
  });
});

describe("validateMap", () => {
  it("flags duplicate letters among one position's targets", () => {
    const map = parseMap(["ABCDE", "FAHAJ"], { x: 0, y: 0 });
    const res = validateMap(map);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('both use "A"'))).toBe(true);
  });

  it("flags a start on the finish line", () => {
    const res = validateMap(parseMap(["ABCDE", "FGHIJ"], { x: 0, y: 1 }));
    expect(res.errors).toContain("Start must be below the finish line");
  });

  it("flags unreachable finish", () => {
    const res = validateMap(parseMap(["ABCDE", "#####", "FGHIJ"], { x: 0, y: 0 }));
    expect(res.errors).toContain("Finish line is not reachable from start");
  });

  it("flags reachable dead ends", () => {
    // Column 0 at y=1 is reachable but its row segment cannot go forward.
    const res = validateMap(parseMap(["#BCDE", "F.HIJ", "KLMNO"], { x: 2, y: 0 }));
    expect(res.errors.some((e) => e.includes("0,1") && e.includes("dead end"))).toBe(true);
  });
});
