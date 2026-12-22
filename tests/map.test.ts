import { describe, expect, it } from "vitest";
import { getTargets, parseMap, validateMap } from "../src/map";

describe("parseMap", () => {
  it("reads trap holes and high barriers, ignoring spaces", () => {
    const map = parseMap(["A  Bo C2 #  .", "FGHIJ"], { x: 0, y: 0 });
    expect(map.tiles.slice(5).map((t) => [t.letter, t.type])).toEqual([
      ["A", "normal"],
      ["B", "trap"],
      ["C", "special"],
      ["", "blocked"],
      ["", "gap"],
    ]);
    expect(map.tiles[7].obstacle).toEqual({ type: "high_barrier", action: "jump", enabled: true });
  });

  it("rejects unknown cells and wrong widths", () => {
    expect(() => parseMap(["ABCD?"], { x: 0, y: 0 })).toThrow("Unknown map cell");
    expect(() => parseMap(["ABCDo"], { x: 0, y: 0 })).toThrow("width 4");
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

describe("barriers", () => {
  const map = parseMap(["ABCDE", "FGHIJ", "KL2MNO", "PQRST"], { x: 1, y: 0 });

  it("are jumped forward, landing on the tile behind", () => {
    const forward = getTargets(map, { x: 1, y: 0 }).find((t) => t.direction === "forward");
    expect(forward).toMatchObject({ tile: { letter: "L" }, landing: { letter: "G" } });
  });

  it("can't be entered from the side", () => {
    expect(getTargets(map, { x: 0, y: 1 }).map((t) => t.direction)).toEqual(["forward"]);
    expect(getTargets(map, { x: 2, y: 1 }).map((t) => t.direction)).toEqual(["forward", "right"]);
  });

  it("can't be jumped without floor behind them", () => {
    for (const behind of ["#", ".", "Go", "G2"]) {
      const blocked = parseMap(["ABCDE", `F${behind}HIJ`, "KL2MNO", "PQRST"], { x: 1, y: 0 });
      expect(getTargets(blocked, { x: 1, y: 0 }).map((t) => t.direction), behind).toEqual(["left", "right"]);
    }
  });

  it("are a way through for validation, and a dead end when they can't be jumped", () => {
    expect(validateMap(parseMap(["ABCDE", "FGHIJ", "K2L2M2N2O2", "PQRST"], { x: 1, y: 0 })).errors).toEqual([]);
    expect(validateMap(parseMap(["ABCDE", "#####", "K2L2M2N2O2", "PQRST"], { x: 1, y: 0 })).ok).toBe(false);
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

  it("counts trap holes for letter uniqueness but not as a way through", () => {
    const dup = validateMap(parseMap(["ABCDE", "FXoHXJ"], { x: 2, y: 0 }));
    expect(dup.errors.some((e) => e.includes('both use "X"'))).toBe(true);
    const wall = validateMap(parseMap(["ABCDE", "FoGoHoIoJo", "KLMNO"], { x: 2, y: 0 }));
    expect(wall.errors).toContain("Finish line is not reachable from start");
  });
});
