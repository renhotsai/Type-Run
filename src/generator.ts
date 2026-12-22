import { getTile, isBarrier, isWalkable } from "./map";
import { MAP_WIDTH, type FloorTile, type GameMap } from "./types";

export const MAP_LENGTH = 40;
/** Rows of light warm-up, and rows of the hardest stretch at the end. */
export const WARM_UP_ROWS = 10;
export const FINAL_ROWS = 10;
/** Every row keeps at least this many columns the player can move forward in. */
export const MIN_FORWARD_COLUMNS = 3;
/** At most this many floor tiles in a row are cut off on both sides. */
export const MAX_LONE_TILES = 1;

/** Chance for a tile to hold an obstacle. The middle rows climb from MIDDLE[0] to MIDDLE[1]. */
const WARM_UP_DENSITY = 0.13;
const MIDDLE_DENSITY = [0.25, 0.45] as const;
const FINAL_DENSITY = 0.6;

type Rng = () => number;
type ObstacleKind = "blocked" | "trap" | "barrier";
const KINDS: readonly ObstacleKind[] = ["blocked", "trap", "barrier"];

/**
 * Seed → map. The same seed always gives the same map, and shared links rely on
 * that: any change to the order or number of random draws changes every link.
 *
 * Obstacles are placed first and letters second, so the letters can come from
 * somewhere else later (article difficulty, issue #8).
 */
export function generateMap(seed: number): GameMap {
  const rng = mulberry32(seed);
  const map = emptyMap(seed);
  placeObstacles(map, rng);
  fillLetters(map, rng);
  return map;
}

function emptyMap(seed: number): GameMap {
  const tiles: FloorTile[] = [];
  for (let y = 0; y < MAP_LENGTH; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) tiles.push({ id: `${x},${y}`, x, y, letter: "", type: "normal" });
  }
  const start = { x: Math.floor(MAP_WIDTH / 2), y: 0 };
  return { seed, width: MAP_WIDTH, length: MAP_LENGTH, tiles, start, finish: { x: start.x, y: MAP_LENGTH - 1 } };
}

/**
 * Works from the start up and never touches the start and finish rows. An
 * obstacle that would break the row below it is not placed; since an empty row
 * always fits, every seed gives a map that can be finished.
 */
function placeObstacles(map: GameMap, rng: Rng): void {
  // One of each kind in the warm-up, so every map shows all three early.
  const warmUpRows = shuffled(range(1, WARM_UP_ROWS), rng);
  const introducedAt = new Map(shuffled(KINDS, rng).map((kind, i) => [warmUpRows[i], kind]));
  const waiting: ObstacleKind[] = []; // introductions that didn't fit yet

  for (let y = 1; y < map.length - 1; y++) {
    const columns = shuffled(range(0, map.width), rng);
    const introduced = introducedAt.get(y);
    if (introduced) waiting.push(introduced);
    if (waiting.length) {
      const i = columns.findIndex((x) => tryPlace(map, x, y, waiting[0]));
      if (i >= 0) {
        columns.splice(i, 1);
        waiting.shift();
      }
    }
    for (const x of columns) {
      if (rng() < density(y)) shuffled(KINDS, rng).some((kind) => tryPlace(map, x, y, kind));
    }
  }
}

function density(y: number): number {
  if (y < WARM_UP_ROWS) return WARM_UP_DENSITY;
  const finalStart = MAP_LENGTH - FINAL_ROWS;
  if (y >= finalStart) return FINAL_DENSITY;
  const [from, to] = MIDDLE_DENSITY;
  return from + ((to - from) * (y - WARM_UP_ROWS)) / (finalStart - 1 - WARM_UP_ROWS);
}

function tryPlace(map: GameMap, x: number, y: number, kind: ObstacleKind): boolean {
  const tile = getTile(map, x, y)!;
  const before = getTile(map, x, y - 1);
  if (isBarrier(before)) return false; // the jump lands here
  if (kind === "barrier") {
    if (!isWalkable(before)) return false; // nowhere to jump from
    tile.type = "special";
    tile.obstacle = { type: "high_barrier", action: "jump", enabled: true };
  } else {
    tile.type = kind;
  }
  if (canLeaveRow(map, y - 1) && loneTiles(map, y) <= MAX_LONE_TILES) return true;
  tile.type = "normal";
  delete tile.obstacle;
  return false;
}

/** How many floor tiles in a row have no floor beside them, so the player there can only go forward. */
function loneTiles(map: GameMap, y: number): number {
  const isFloor = (x: number) => isWalkable(getTile(map, x, y));
  return range(0, map.width).filter((x) => isFloor(x) && !isFloor(x - 1) && !isFloor(x + 1)).length;
}

/** Enough columns lead forward, and no stretch of floor is a dead end. */
function canLeaveRow(map: GameMap, y: number): boolean {
  let forwardColumns = 0;
  let stretchIsDeadEnd = false;
  for (let x = 0; x <= map.width; x++) {
    const tile = getTile(map, x, y);
    const next = getTile(map, x, y + 1);
    const leadsForward = (isWalkable(tile) || isBarrier(tile)) && (isWalkable(next) || isBarrier(next));
    if (leadsForward) forwardColumns++;
    if (isWalkable(tile)) {
      const startsStretch = !isWalkable(getTile(map, x - 1, y));
      stretchIsDeadEnd = !leadsForward && (startsStretch || stretchIsDeadEnd);
    } else if (stretchIsDeadEnd) {
      return false;
    }
  }
  return forwardColumns >= MIN_FORWARD_COLUMNS;
}

/**
 * Random A–Z. A tile never shares its letter with one that can be a target at the
 * same time, nor with the letter typed to get next to it, so an extra tap of
 * the last letter can't move on.
 */
function fillLetters(map: GameMap, rng: Rng): void {
  for (const tile of map.tiles) {
    if (tile.type === "blocked") continue;
    const { x, y } = tile;
    const taken = [
      getTile(map, x - 1, y),
      getTile(map, x - 2, y),
      getTile(map, x - 1, y - 1),
      getTile(map, x, y - 1),
      getTile(map, x + 1, y - 1),
      getTile(map, x, y - 2), // a barrier here lands the player right before this tile
    ].map((t) => t?.letter);
    const free = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter((letter) => !taken.includes(letter));
    tile.letter = free[Math.floor(rng() * free.length)];
  }
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => from + i);
}

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Small seeded generator (mulberry32): 32-bit seed → numbers in [0, 1). */
function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
