import { describe, expect, it } from "vitest";
import { FINAL_ROWS, MAP_LENGTH, MIN_FORWARD_COLUMNS, WARM_UP_ROWS, generateMap } from "../src/generator";
import { getTargets, getTile, isWalkable, validateMap } from "../src/map";
import type { FloorTile } from "../src/types";

const maps = Array.from({ length: 2000 }, (_, seed) => generateMap(seed));
const cell = (t: FloorTile) => (t.type === "blocked" ? "#" : t.letter + (t.type === "trap" ? "o" : t.obstacle ? "2" : ""));

describe("generateMap", () => {
  it("gives the same map for the same seed and different maps for different seeds", () => {
    expect(generateMap(42)).toEqual(generateMap(42));
    expect(new Set(maps.map((m) => m.tiles.map(cell).join(" "))).size).toBe(maps.length);
  });

  it("keeps old shared links working (a failure here means every link changed)", () => {
    expect(generateMap(42).tiles.slice(-30).map(cell).join(" ")).toMatchInlineSnapshot(`"# Q Z W2 R2 I2 W M2 Xo F D # I Z N2 Z # A R2 Po Y G2 Z2 F X2 I N L E I"`);
  });

  it("always passes validation", () => {
    for (const map of maps) expect(validateMap(map).errors, `seed ${map.seed}`).toEqual([]);
  });

  it("always leaves enough columns to move forward in", () => {
    for (const map of maps) {
      for (let y = 0; y < map.length - 1; y++) {
        const open = map.tiles.filter((t) => t.y === y && isWalkable(t) && isWalkable(getTile(map, t.x, y + 1)));
        expect(open.length, `seed ${map.seed} row ${y}`).toBeGreaterThanOrEqual(MIN_FORWARD_COLUMNS);
      }
    }
  });

  it("never reuses a tile's letter on its next steps, so an extra tap can't move on", () => {
    for (const map of maps) {
      const repeats = map.tiles.filter((t) => isWalkable(t) && getTargets(map, t).some((n) => n.tile.letter === t.letter));
      expect(repeats, `seed ${map.seed}`).toEqual([]);
    }
  });

  it("shows all three obstacles in the warm-up and none on the start and finish rows", () => {
    for (const map of maps) {
      const obstacles = map.tiles.filter((t) => t.type !== "normal");
      const early = new Set(obstacles.filter((t) => t.y < WARM_UP_ROWS).map((t) => t.type));
      expect([...early].sort(), `seed ${map.seed}`).toEqual(["blocked", "special", "trap"]);
      expect(obstacles.some((t) => t.y === 0 || t.y === map.length - 1)).toBe(false);
    }
  });

  it("gets denser from warm-up to middle to the final rows", () => {
    const perRow = (from: number, to: number) =>
      maps.flatMap((m) => m.tiles).filter((t) => t.type !== "normal" && t.y >= from && t.y < to).length / maps.length / (to - from);
    const finalStart = MAP_LENGTH - FINAL_ROWS;
    const warmUp = perRow(1, WARM_UP_ROWS);
    const middle = perRow(WARM_UP_ROWS, finalStart);
    const final = perRow(finalStart, MAP_LENGTH - 1);
    expect(middle).toBeGreaterThan(warmUp * 1.2);
    expect(final).toBeGreaterThan(middle * 1.2);
  });

  it("uses every letter about equally", () => {
    const counts = new Map<string, number>();
    for (const t of maps.flatMap((m) => m.tiles)) if (t.letter) counts.set(t.letter, (counts.get(t.letter) ?? 0) + 1);
    expect(counts.size).toBe(26);
    expect(Math.min(...counts.values())).toBeGreaterThan(Math.max(...counts.values()) * 0.9);
  });
});
