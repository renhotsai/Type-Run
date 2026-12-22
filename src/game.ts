import { isBarrier } from "./map";
import type { Course, Direction, FloorTile, PlayerState, SpecialAction, Target } from "./types";

/** Keyboard lock after falling into a trap hole. The run timer keeps going. */
export const TRAP_LOCK_MS = 3000;
/** The second tap of a jump must land within this time of the first. */
export const JUMP_WINDOW_MS = 500;

export type JumpFail = { kind: "jump-fail"; reason: "wrong-key" | "timeout"; tile: FloorTile };

export type MoveResult =
  | { kind: "ignored" }
  | { kind: "miss"; letter: string }
  | {
      kind: "move";
      letter: string;
      direction: Direction;
      from: { x: number; y: number };
      /** How the player got past the obstacle, "none" for a plain step. */
      action: SpecialAction;
      finished: boolean;
    }
  | { kind: "fall"; tile: FloorTile }
  | { kind: "bump"; tile: FloorTile }
  | { kind: "jump-start"; tile: FloorTile }
  | JumpFail;

export interface RunStats {
  moves: number;
  /** Letters that matched no target. Failed jumps are counted separately. */
  misses: number;
  falls: number;
  jumpFails: number;
  /** Wrong obstacles run into at a word's end. */
  bumps: number;
  startedAt: number | null;
  finishedAt: number | null;
}

/**
 * Pure game logic, no DOM. Position updates immediately on a correct letter
 * (design doc §5.4); rendering animates afterwards and never gates input.
 * Only a trap hole locks input. Scoring is left to the scoring step.
 */
export class Game {
  player!: PlayerState;
  stats!: RunStats;
  private targets: Target[] = [];
  private jump: { target: Target; startedAt: number } | null = null;
  private lockedUntil = -Infinity;

  constructor(readonly course: Course, private now: () => number = () => performance.now()) {
    this.reset();
  }

  reset(): void {
    const start = this.course.restart();
    this.player = { x: start.x, y: start.y, score: 0, combo: 0, bestCombo: 0 };
    this.stats = { moves: 0, misses: 0, falls: 0, jumpFails: 0, bumps: 0, startedAt: null, finishedAt: null };
    this.jump = null;
    this.lockedUntil = -Infinity;
    this.refreshTargets();
  }

  get finished(): boolean {
    return this.stats.finishedAt !== null;
  }

  /** Milliseconds until typing works again, 0 when not locked. */
  get lockRemainingMs(): number {
    return Math.max(0, this.lockedUntil - this.now());
  }

  /** The jump target waiting for its second tap, if any. */
  get pendingJump(): Target | null {
    return this.jump?.target ?? null;
  }

  /** Current legal next steps, each with a unique letter. */
  getTargets(): readonly Target[] {
    return this.targets;
  }

  /** Call every frame: fails a pending jump once its time window has passed. */
  update(): JumpFail | null {
    if (!this.jump || this.now() - this.jump.startedAt <= JUMP_WINDOW_MS) return null;
    return this.failJump(this.jump.target.tile, "timeout");
  }

  handleLetter(raw: string): MoveResult {
    const letter = raw.toUpperCase();
    if (!this.course.keys.test(letter) || this.finished || this.lockRemainingMs > 0) return { kind: "ignored" };

    this.stats.startedAt ??= this.now();
    this.update();

    if (this.jump) {
      const { target } = this.jump;
      return target.tile.letter === letter ? this.moveTo(target) : this.failJump(target.tile, "wrong-key");
    }

    const target = this.targets.find((t) => t.tile.letter === letter);
    if (!target) {
      this.stats.misses++;
      this.player.combo = 0;
      return { kind: "miss", letter };
    }

    const { tile } = target;
    if (tile.type === "trap") {
      // The player drops in and is put back on the tile they came from, so the
      // logical position never changes.
      this.stats.falls++;
      this.player.combo = 0;
      this.lockedUntil = this.now() + TRAP_LOCK_MS;
      this.course.fell(target);
      return { kind: "fall", tile };
    }
    if (target.solid) {
      this.stats.bumps++;
      this.player.combo = 0;
      this.course.bumped(target);
      return { kind: "bump", tile };
    }
    if (isBarrier(tile)) {
      this.jump = { target, startedAt: this.now() };
      return { kind: "jump-start", tile };
    }
    return this.moveTo(target);
  }

  private moveTo(target: Target): MoveResult {
    const { tile, landing, direction } = target;
    const letter = tile.letter; // the course may relabel the tile once it is used
    const from = { x: this.player.x, y: this.player.y };
    this.jump = null;
    this.player.x = landing.x;
    this.player.y = landing.y;
    this.player.combo++;
    this.player.bestCombo = Math.max(this.player.bestCombo, this.player.combo);
    this.stats.moves++;

    const finished = this.course.moved(target);
    if (finished) this.stats.finishedAt = this.now();
    this.refreshTargets();
    return { kind: "move", letter, direction, from, action: tile.obstacle?.action ?? "none", finished };
  }

  private failJump(tile: FloorTile, reason: JumpFail["reason"]): JumpFail {
    this.jump = null;
    this.stats.jumpFails++;
    this.player.combo = 0;
    return { kind: "jump-fail", reason, tile };
  }

  private refreshTargets(): void {
    this.targets = this.finished ? [] : this.course.targetsFrom(this.player);
  }
}
