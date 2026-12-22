// Data structures follow design doc v0.8 §9. Fields used by later phases
// (obstacles, score, combo) are present so the generator and obstacle
// system can plug in without reshaping the model.

/**
 * "trap" (a visible hole, issue #3) is not in the design doc: unlike "gap" it has
 * a letter and can be typed, but the player falls and ends up back where they were.
 * "closed" is floor the player already used in an article run (issue #8).
 */
export type TileType = "normal" | "blocked" | "special" | "gap" | "trap" | "closed";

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
   * at a word's end. "" for tiles that can't be typed (gap, blocked, or not next).
   */
  letter: string;
  type: TileType;
  obstacle?: Obstacle;
  /** The letter here was written for the player when they landed, so it is shown to them. */
  filled?: boolean;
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
  /** The wrong obstacle at a word's end: the player runs into it and stays put. */
  solid?: boolean;
}

/** Where a run takes place. The game asks it what can be typed and tells it what happened. */
export interface Course {
  /** Go back to the beginning and return the start position. */
  restart(): Point;
  /** Keys that mean something here; the game ignores any other. */
  readonly keys: RegExp;
  /** Tiles to draw. */
  readonly tiles: readonly FloorTile[];
  /** Rows in the whole course, Infinity when it isn't known ahead. */
  readonly rows: number;
  isFinishLine(tile: FloorTile): boolean;
  /** Legal next steps from the player's position, each with its own key. */
  targetsFrom(pos: Point): Target[];
  /** The player landed. Returns true when that ends the run. */
  moved(target: Target): boolean;
  fell(target: Target): void;
  bumped(target: Target): void;
}
