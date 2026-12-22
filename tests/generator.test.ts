import { describe, expect, it } from "vitest";
import { FINAL_ROWS, MAP_LENGTH, MAX_LONE_TILES, MIN_FORWARD_COLUMNS, WARM_UP_ROWS, generateMap } from "../src/generator";
import { SYMBOL_OBSTACLES, getTargets, getTile, isBarrier, isObstacle, isWalkable, validateMap } from "../src/map";
import type { FloorTile, GameMap } from "../src/types";

const maps = Array.from({ length: 2000 }, (_, seed) => generateMap(seed));
const isCrossing = (map: GameMap, y: number) => /[ ,.]/.test(getTile(map, 0, y)?.letter ?? "");
/** The tiles as they were before the crossings and their landing rows were put in. */
const baseTiles = (map: GameMap) => {
  const rows = Array.from({ length: map.length }, (_, y) => y).filter((y) => !isCrossing(map, y) && !isCrossing(map, y - 1));
  return rows.flatMap((row, y) => map.tiles.filter((t) => t.y === row).map((t) => ({ ...t, y })));
};
const bases = maps.map(baseTiles);
const cell = (t: FloorTile) => (t.type === "blocked" ? "#" : t.letter + (t.type === "trap" ? "o" : t.obstacle ? "2" : ""));

describe("generateMap", () => {
  it("gives the same map for the same seed and different maps for different seeds", () => {
    expect(generateMap(42)).toEqual(generateMap(42));
    expect(new Set(maps.map((m) => m.tiles.map(cell).join(" "))).size).toBe(maps.length);
  });

  it("keeps old shared links working (a failure here means every link changed)", () => {
    expect(generateMap(42).tiles.slice(-30).map(cell).join(" ")).toMatchInlineSnapshot(`"Go J2 Y R G2 Oo I L Do P X R2 N X Q2 V2 K P Lo N Q O2 # I D A T K H A"`);
  });

  it("always passes validation", () => {
    for (const map of maps) expect(validateMap(map).errors, `seed ${map.seed}`).toEqual([]);
  });

  it("always leaves enough columns to move forward in", () => {
    for (const map of maps) {
      for (let y = 0; y < map.length - 1; y++) {
        const passable = (t: FloorTile | undefined) => isWalkable(t) || isObstacle(t);
        const open = map.tiles.filter((t) => t.y === y && passable(t) && passable(getTile(map, t.x, y + 1)));
        expect(open.length, `seed ${map.seed} row ${y}`).toBeGreaterThanOrEqual(MIN_FORWARD_COLUMNS);
      }
    }
  });

  it("can jump every barrier, always onto plain floor", () => {
    for (const map of maps) {
      for (const barrier of map.tiles.filter(isBarrier)) {
        const target = getTargets(map, { x: barrier.x, y: barrier.y - 1 }).find((t) => t.tile === barrier);
        expect(isWalkable(getTile(map, barrier.x, barrier.y - 1)), `seed ${map.seed} ${barrier.id}`).toBe(true);
        expect(target?.landing, `seed ${map.seed} ${barrier.id}`).toMatchObject({ type: "normal", y: barrier.y + 1 });
      }
    }
  });

  it("cuts off at most one tile of floor per row", () => {
    for (const map of maps) {
      for (let y = 0; y < map.length; y++) {
        const isFloor = (x: number) => isWalkable(getTile(map, x, y));
        const lone = [0, 1, 2, 3, 4].filter((x) => isFloor(x) && !isFloor(x - 1) && !isFloor(x + 1));
        expect(lone.length, `seed ${map.seed} row ${y}`).toBeLessThanOrEqual(MAX_LONE_TILES);
      }
    }
  });

  it("spreads obstacles evenly over the columns, so no lane is a free run", () => {
    const perColumn = [0, 0, 0, 0, 0];
    for (const t of maps.flatMap((m) => m.tiles)) if (t.type !== "normal") perColumn[t.x]++;
    expect(Math.min(...perColumn)).toBeGreaterThan(Math.max(...perColumn) * 0.8);
  });

  it("never reuses the letter just typed on the next steps, so an extra tap can't move on", () => {
    for (const map of maps) {
      const repeats = map.tiles
        .filter(isWalkable)
        .flatMap((t) => getTargets(map, t))
        .filter((typed) => typed.tile.type !== "trap")
        .filter((typed) => getTargets(map, typed.landing).some((n) => n.tile.letter === typed.tile.letter));
      expect(repeats, `seed ${map.seed}`).toEqual([]);
    }
  });

  it("shows all three obstacles in the warm-up and none on the start and finish rows", () => {
    for (const map of maps) {
      const obstacles = bases[map.seed].filter((t) => t.type !== "normal");
      const early = new Set(obstacles.filter((t) => t.y < WARM_UP_ROWS).map((t) => t.type));
      expect([...early].sort(), `seed ${map.seed}`).toEqual(["blocked", "special", "trap"]);
      expect(obstacles.some((t) => t.y === 0 || t.y === MAP_LENGTH - 1)).toBe(false);
    }
  });

  it("gets denser from warm-up to middle to the final rows", () => {
    const perRow = (from: number, to: number) =>
      bases.flat().filter((t) => t.type !== "normal" && t.y >= from && t.y < to).length / maps.length / (to - from);
    const finalStart = MAP_LENGTH - FINAL_ROWS;
    const warmUp = perRow(1, WARM_UP_ROWS);
    const middle = perRow(WARM_UP_ROWS, finalStart);
    const final = perRow(finalStart, MAP_LENGTH - 1);
    expect(middle).toBeGreaterThan(warmUp * 1.2);
    expect(final).toBeGreaterThan(middle * 1.2);
  });

  it("uses every letter about equally", () => {
    const counts = new Map<string, number>();
    for (const t of bases.flat()) if (t.letter) counts.set(t.letter, (counts.get(t.letter) ?? 0) + 1);
    expect(counts.size).toBe(26);
    expect(Math.min(...counts.values())).toBeGreaterThan(Math.max(...counts.values()) * 0.9);
  });

  it("crosses the whole track with each symbol obstacle twice, the first three early on", () => {
    for (const map of maps) {
      const rows = Array.from({ length: map.length }, (_, y) => y).filter((y) => isCrossing(map, y));
      const symbols = rows.map((y) => getTile(map, 0, y)!.letter);
      expect([...symbols].sort(), `seed ${map.seed}`).toEqual([" ", " ", ",", ",", ".", "."]);
      expect(new Set(symbols.slice(0, 3)).size, `seed ${map.seed}`).toBe(3);
      expect(rows[2], `seed ${map.seed}`).toBeLessThan(map.length / 2);
      for (const y of rows) {
        for (let x = 0; x < map.width; x++) {
          expect(getTile(map, x, y)!.obstacle).toEqual(SYMBOL_OBSTACLES[getTile(map, x, y)!.letter]);
          expect(isWalkable(getTile(map, x, y + 1))).toBe(true);
          if (!isWalkable(getTile(map, x, y - 1))) continue;
          const over = getTargets(map, { x, y: y - 1 }).find((t) => t.tile.y === y);
          expect(over?.landing).toMatchObject({ x, y: y + 1 });
        }
      }
    }
  });
});
