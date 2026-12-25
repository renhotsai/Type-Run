// Data structures follow design doc v0.8 §9. Fields used by later phases
// (obstacles, score, combo) are present so the generator and obstacle
// system can plug in without reshaping the model.

/**
 * "trap" (a visible hole, issue #3) is not in the design doc: unlike "gap" it has
 * a letter and can be typed, but the player falls and ends up back where they were.
 */
export type TileType = "normal" | "blocked" | "special" | "gap" | "trap";

export type ObstacleType = "low_barrier" | "high_barrier" | "small_obstacle" | "wall" | "ditch";

export type SpecialAction = "none" | "jump" | "slide" | "step_over" | "climb";

export interface Obstacle {
  type: ObstacleType;
  action: SpecialAction;
  enabled: boolean;
}

export interface FloorTile {
  id: string;
  x: number;
  y: number;
  /**
   * The key that takes this tile: A–Z, or space / comma / period for the obstacles
   * at a word's end. "" for tiles that can't be typed (gap, blocked, or plain floor).
   */
  letter: string;
  type: TileType;
  obstacle?: Obstacle;
}

export interface Point {
  x: number;
  y: number;
}

export const MAP_WIDTH = 5;

export interface GameMap {
  seed: number;
  width: typeof MAP_WIDTH;
  length: number;
  /** Row-major: tiles[y * width + x]. y = 0 is the start side, y grows forward. */
  tiles: FloorTile[];
  start: Point;
  /** Reaching any walkable tile on finish.y (the finish line) completes the run. */
  finish: Point;
}

export interface PlayerState {
  x: number;
  y: number;
  score: number;
  /** Steps forward since the last mistake or fall. */
  combo: number;
  bestCombo: number;
}

export type Direction = "left" | "forward" | "right";

export interface Target {
  direction: Direction;
  /** The tile whose letter is typed. */
  tile: FloorTile;
  /** Where the player ends up: past a barrier, back where they were for a trap hole. */
  landing: FloorTile;
}

/** Where a run takes place. The game asks it what can be typed and tells it what happened. */
export interface Course {
  /** Go back to the beginning and return the start position. */
  restart(): Point;
  /** Keys that mean something here; the game ignores any other. */
  readonly keys: RegExp;
  /** Tiles to draw. */
  readonly tiles: readonly FloorTile[];
  /** Rows in the whole course, more than `tiles` holds when only a part is drawn. */
  readonly rows: number;
  /** Wrong keys that still let the player through. */
  readonly typos: number;
  /** The typos the player isn't told about until the result: wrong obstacles, which are passed all the same. */
  readonly quietTypos: number;
  isFinishLine(tile: FloorTile): boolean;
  /** Legal next steps from the player's position, each with its own key. */
  targetsFrom(pos: Point): Target[];
  /** How long the player has for the second key of a jump. */
  readonly jumpWindowMs: number;
  /** Falls and crashes play out, but the keyboard stays unlocked. */
  readonly neverLocks?: boolean;
  /** The second key to jump a ×2 barrier, null for its own letter again. */
  jumpKey(barrier: FloorTile): string | null;
  /** The player landed. Returns true when that ends the run. */
  moved(target: Target): boolean;
  fell(target: Target): void;
}
