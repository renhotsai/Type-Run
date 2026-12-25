import { MAP_WIDTH, type Course, type Direction, type FloorTile, type GameMap, type Obstacle, type Point, type Target } from "./types.js";

/** Obstacles passed with a key of their own instead of a letter. */
export const SYMBOL_OBSTACLES: Readonly<Record<string, Obstacle>> = {
  " ": { type: "ditch", action: "jump", enabled: true },
  ",": { type: "low_barrier", action: "slide", enabled: true },
  ".": { type: "wall", action: "climb", enabled: true },
};

const DIRECTIONS: ReadonlyArray<{ direction: Direction; dx: number; dy: number }> = [
  { direction: "left", dx: -1, dy: 0 },
  { direction: "forward", dx: 0, dy: 1 },
  { direction: "right", dx: 1, dy: 0 },
];

/** How parseMap writes the obstacles above. */
const SYMBOL_CELLS: Readonly<Record<string, string>> = { _: " ", "-": ",", "=": "." };

/**
 * Parse a hand-written map. Rows are written top-to-bottom as they appear on
 * screen, so the LAST string is the start row (y = 0) and the FIRST string is
 * the finish row.
 *   A–Z  normal tile with that letter
 *   Ao   trap hole with that letter
 *   A2   high barrier with that letter (typed twice to jump)
 *   .    gap (missing floor)
 *   #    blocked tile
 *   _ - =  ditch, low pipe, wall: the obstacles with a key of their own
 * Spaces are ignored, so columns can be lined up.
 */
export function parseMap(rows: string[], start: Point, seed = 0): GameMap {
  const length = rows.length;
  const tiles: FloorTile[] = [];
  for (let y = 0; y < length; y++) {
    const row = rows[length - 1 - y].match(/[A-Z][o2]?|\S/g) ?? [];
    if (row.length !== MAP_WIDTH) {
      throw new Error(`Row y=${y} has width ${row.length}, expected ${MAP_WIDTH}`);
    }
    for (let x = 0; x < MAP_WIDTH; x++) {
      const cell = row[x];
      const letter = cell[0];
      const id = `${x},${y}`;
      if (cell === ".") tiles.push({ id, x, y, letter: "", type: "gap" });
      else if (cell === "#") tiles.push({ id, x, y, letter: "", type: "blocked" });
      else if (cell in SYMBOL_CELLS) {
        const key = SYMBOL_CELLS[cell];
        tiles.push({ id, x, y, letter: key, type: "special", obstacle: SYMBOL_OBSTACLES[key] });
      } else if (/^[A-Z]$/.test(cell)) tiles.push({ id, x, y, letter, type: "normal" });
      else if (/^[A-Z]o$/.test(cell)) tiles.push({ id, x, y, letter, type: "trap" });
      else if (/^[A-Z]2$/.test(cell)) {
        tiles.push({ id, x, y, letter, type: "special", obstacle: { type: "high_barrier", action: "jump", enabled: true } });
      } else throw new Error(`Unknown map cell "${cell}" at ${id}`);
    }
  }
  return {
    seed,
    width: MAP_WIDTH,
    length,
    tiles,
    start,
    finish: { x: start.x, y: length - 1 },
  };
}

export function getTile(map: GameMap, x: number, y: number): FloorTile | undefined {
  if (x < 0 || x >= map.width || y < 0 || y >= map.length) return undefined;
  return map.tiles[y * map.width + x];
}

export function isBarrier(tile: FloorTile | undefined): boolean {
  return tile?.obstacle?.enabled === true && tile.obstacle.type === "high_barrier";
}

/** Whether a tile holds something to get past, landing on the tile behind it. */
export function isObstacle(tile: FloorTile | undefined): boolean {
  return tile?.obstacle?.enabled === true;
}

/** Walkable = the player can stand on it, so not blocked / gap / trap, and no obstacle on it. */
export function isWalkable(tile: FloorTile | undefined): tile is FloorTile {
  return !!tile && (tile.type === "normal" || tile.type === "special") && !isObstacle(tile);
}

/**
 * Tiles that can be typed from a position: left, forward, right only (§3.2).
 * An obstacle stands across the lane, so it is only passed forward, and only when
 * there is floor to land on behind it.
 */
export function getTargets(map: GameMap, pos: Point): Target[] {
  const out: Target[] = [];
  for (const { direction, dx, dy } of DIRECTIONS) {
    const tile = getTile(map, pos.x + dx, pos.y + dy);
    if (tile?.type === "trap") {
      out.push({ direction, tile, landing: getTile(map, pos.x, pos.y)! });
    } else if (tile && isObstacle(tile)) {
      const landing = getTile(map, tile.x, tile.y + 1);
      if (direction === "forward" && isWalkable(landing)) out.push({ direction, tile, landing });
    } else if (isWalkable(tile)) {
      out.push({ direction, tile, landing: tile });
    }
  }
  return out;
}

export function isFinish(map: GameMap, pos: Point): boolean {
  return pos.y === map.finish.y;
}

/** Rows around the player that are drawn; a long map has hundreds. */
const DRAWN_BEHIND = 8; // the camera stops at the end while the player walks on
const DRAWN_AHEAD = 12;

/** The tiles to draw for a player on row y. */
export function tilesAround(map: GameMap, y: number): readonly FloorTile[] {
  return map.tiles.slice(Math.max(0, y - DRAWN_BEHIND) * map.width, (y + DRAWN_AHEAD + 1) * map.width);
}

/** A run over a finished map: get to the last row. */
export function mapCourse(map: GameMap): Course {
  let row = map.start.y;
  return {
    restart: () => {
      row = map.start.y;
      return map.start;
    },
    keys: /^[A-Z ,.]$/,
    get tiles() {
      return tilesAround(map, row);
    },
    rows: map.length,
    typos: 0, // a wrong key never gets past anything here
    quietTypos: 0,
    isFinishLine: (tile) => tile.y === map.finish.y && isWalkable(tile),
    targetsFrom: (pos) => getTargets(map, pos),
    jumpWindowMs: 500,
    jumpKey: () => null,
    moved: ({ landing }) => {
      row = landing.y;
      return isFinish(map, landing);
    },
    fell: () => {},
  };
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Checks from design doc §4.3:
 *  - start tile is walkable
 *  - every position's legal next-step letters are unique (trap holes included)
 *  - the finish line is reachable from start (BFS)
 *  - no reachable position is a dead end that can't reach the finish
 * Trap holes never count as a way through, since falling in puts the player back.
 */
export function validateMap(map: GameMap): ValidationResult {
  const errors: string[] = [];

  if (!isWalkable(getTile(map, map.start.x, map.start.y))) {
    errors.push(`Start ${map.start.x},${map.start.y} is not walkable`);
    return { ok: false, errors };
  }

  if (map.start.y >= map.finish.y) {
    errors.push("Start must be below the finish line");
    return { ok: false, errors };
  }

  for (const tile of map.tiles) {
    if (!isWalkable(tile) && !isObstacle(tile)) continue;
    const symbol = SYMBOL_OBSTACLES[tile.letter];
    const isValid = symbol ? symbol.type === tile.obstacle?.type : /^[A-Z]$/.test(tile.letter);
    if (!isValid) errors.push(`Tile ${tile.id} has invalid letter "${tile.letter}"`);
    if (!isWalkable(tile) || tile.y === map.finish.y) continue; // no next step from here
    const seen = new Map<string, Direction>();
    for (const t of getTargets(map, tile)) {
      const prev = seen.get(t.tile.letter);
      if (prev) errors.push(`Tile ${tile.id}: ${prev} and ${t.direction} both use "${t.tile.letter}"`);
      seen.set(t.tile.letter, t.direction);
    }
  }

  // Forward BFS from start.
  const reachable = new Set<string>();
  const queue: FloorTile[] = [getTile(map, map.start.x, map.start.y)!];
  reachable.add(queue[0].id);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const { landing } of getTargets(map, cur)) {
      if (!reachable.has(landing.id)) {
        reachable.add(landing.id);
        queue.push(landing);
      }
    }
  }

  // A tile can finish if it is on the finish line or can step to a tile that can.
  // Moves never go backward, so process rows from the finish down; within a row,
  // sideways moves connect each contiguous walkable segment.
  const canFinish = new Set<string>();
  for (let y = map.length - 1; y >= 0; y--) {
    let x = 0;
    while (x < map.width) {
      if (!isWalkable(getTile(map, x, y))) { x++; continue; }
      const seg: FloorTile[] = [];
      while (x < map.width && isWalkable(getTile(map, x, y))) seg.push(getTile(map, x++, y)!);
      const segOk = y === map.finish.y || seg.some((t) => getTargets(map, t).some((n) => n.landing.y > y && canFinish.has(n.landing.id)));
      if (segOk) for (const t of seg) canFinish.add(t.id);
    }
  }

  if (![...reachable].some((id) => getTileById(map, id).y === map.finish.y)) {
    errors.push("Finish line is not reachable from start");
  }
  for (const id of reachable) {
    if (!canFinish.has(id)) errors.push(`Tile ${id} is reachable but is a dead end`);
  }

  return { ok: errors.length === 0, errors };
}

function getTileById(map: GameMap, id: string): FloorTile {
  const [x, y] = id.split(",").map(Number);
  return getTile(map, x, y)!;
}
