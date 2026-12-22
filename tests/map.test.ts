import { describe, expect, it } from "vitest";
import { getTargets, getTile, isWalkable, parseMap, validateMap } from "../src/map";
import { createObstacleMap } from "../src/maps/obstacleMap";

describe("obstacle map", () => {
  const map = createObstacleMap();
  const rowsOf = (match: (t: (typeof map.tiles)[number]) => boolean) => map.tiles.filter(match).map((t) => t.y);

  it("passes validation and is 40 rows long", () => {
    expect(validateMap(map).errors).toEqual([]);
    expect(map.length).toBe(40);
  });

  it("introduces blocked tiles, then holes, then barriers, and mixes them at the end", () => {
    const blocked = rowsOf((t) => t.type === "blocked");
    const traps = rowsOf((t) => t.type === "trap");
    const barriers = rowsOf((t) => t.obstacle?.type === "high_barrier");
    for (const rows of [blocked, traps, barriers]) {
      expect(rows.length).toBeGreaterThanOrEqual(5);
      expect(Math.max(...rows)).toBeGreaterThanOrEqual(30);
    }
    expect(Math.min(...blocked)).toBeLessThan(Math.min(...traps));
    expect(Math.min(...traps)).toBeLessThan(Math.min(...barriers));
  });

  it("always leaves at least three columns to move forward in", () => {
    for (let y = 0; y < map.length - 1; y++) {
      const open = map.tiles.filter((t) => t.y === y && isWalkable(t) && isWalkable(getTile(map, t.x, y + 1)));
      expect(open.length, `row ${y}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("never reuses a tile's letter on its next steps, so an extra tap can't move on", () => {
    for (const tile of map.tiles.filter(isWalkable)) {
      expect(getTargets(map, tile).map((t) => t.tile.letter)).not.toContain(tile.letter);
    }
  });
});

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
