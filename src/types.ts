// Data structures follow design doc v0.8 §9. Fields used by later phases
// (obstacles, score, combo) are present so the generator and obstacle
// system can plug in without reshaping the model.

/**
 * "trap" (a visible hole, issue #3) is not in the design doc: unlike "gap" it has
 * a letter and can be typed, but the player falls and ends up back where they were.
 */
export type TileType = "normal" | "blocked" | "special" | "gap" | "trap";

export type ObstacleType = "low_barrier" | "high_barrier" | "small_obstacle" | "wall";

export type SpecialAction = "none" | "jump" | "slide" | "step_over";

export interface Obstacle {
  type: ObstacleType;
  action: SpecialAction;
  enabled: boolean;
}

export interface FloorTile {
  id: string;
  x: number;
  y: number;
  /** A–Z for tiles that can be typed, "" for gap / blocked. */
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
