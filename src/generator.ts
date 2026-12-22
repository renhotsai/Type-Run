import { getTile, isWalkable } from "./map";
import { MAP_WIDTH, type FloorTile, type GameMap } from "./types";

export const MAP_LENGTH = 40;
/** Rows of light warm-up, and rows of the hardest stretch at the end. */
export const WARM_UP_ROWS = 10;
export const FINAL_ROWS = 10;
/** Every row keeps at least this many columns the player can move forward in. */
export const MIN_FORWARD_COLUMNS = 3;

/** Chance for a tile to hold an obstacle. The middle rows climb from MIDDLE[0] to MIDDLE[1]. */
const WARM_UP_DENSITY = 0.12;
const MIDDLE_DENSITY = [0.2, 0.38] as const;
const FINAL_DENSITY = 0.5;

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

  for (let y = 1; y < map.length - 1; y++) {
    const columns = shuffled(range(0, map.width), rng);
    const introduced = introducedAt.get(y);
    if (introduced) columns.splice(0, columns.findIndex((x) => tryPlace(map, x, y, introduced)) + 1);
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
  if (kind === "barrier") {
    tile.type = "special";
    tile.obstacle = { type: "high_barrier", action: "jump", enabled: true };
    return true;
  }
  tile.type = kind;
  if (canLeaveRow(map, y - 1)) return true;
  tile.type = "normal";
  return false;
}

/** Enough columns lead forward, and no stretch of the row is a dead end. */
function canLeaveRow(map: GameMap, y: number): boolean {
  let forwardColumns = 0;
  let stretchIsDeadEnd = false;
  for (let x = 0; x <= map.width; x++) {
    if (!isWalkable(getTile(map, x, y))) {
      if (stretchIsDeadEnd) return false;
      continue;
    }
    const startsStretch = !isWalkable(getTile(map, x - 1, y));
    const leadsForward = isWalkable(getTile(map, x, y + 1));
    if (leadsForward) forwardColumns++;
    stretchIsDeadEnd = !leadsForward && (startsStretch || stretchIsDeadEnd);
  }
  return forwardColumns >= MIN_FORWARD_COLUMNS;
}

/**
 * Random A–Z. A tile never shares its letter with one that can be a target at the
 * same time, nor with one the player could step onto it from, so an extra tap of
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
