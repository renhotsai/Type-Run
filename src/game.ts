import { getTargets, isFinish } from "./map";
import type { Direction, FloorTile, GameMap, PlayerState, Target } from "./types";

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
      jumped: boolean;
      finished: boolean;
    }
  | { kind: "fall"; tile: FloorTile }
  | { kind: "jump-start"; tile: FloorTile }
  | JumpFail;

export interface RunStats {
  moves: number;
  /** Letters that matched no target. Failed jumps are counted separately. */
  misses: number;
  falls: number;
  jumpFails: number;
  startedAt: number | null;
  finishedAt: number | null;
}

/**
 * Pure game logic, no DOM. Position updates immediately on a correct letter
 * (design doc §5.4); rendering animates afterwards and never gates input.
 * Only a trap hole locks input. Scoring is left to the scoring step.
 */
export class Game {
  readonly map: GameMap;
  player!: PlayerState;
  stats!: RunStats;
  private targets: Target[] = [];
  private jump: { target: Target; startedAt: number } | null = null;
  private lockedUntil = -Infinity;

  constructor(map: GameMap, private now: () => number = () => performance.now()) {
    this.map = map;
    this.reset();
  }

  reset(): void {
    this.player = { x: this.map.start.x, y: this.map.start.y, score: 0, combo: 0, bestCombo: 0 };
    this.stats = { moves: 0, misses: 0, falls: 0, jumpFails: 0, startedAt: null, finishedAt: null };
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
    if (!/^[A-Z]$/.test(letter) || this.finished || this.lockRemainingMs > 0) return { kind: "ignored" };

    this.stats.startedAt ??= this.now();
    this.update();

    if (this.jump) {
      const { target } = this.jump;
      return target.tile.letter === letter ? this.moveTo(target, true) : this.failJump(target.tile, "wrong-key");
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
      return { kind: "fall", tile };
    }
    if (tile.obstacle?.enabled && tile.obstacle.action === "jump") {
      this.jump = { target, startedAt: this.now() };
      return { kind: "jump-start", tile };
    }
    return this.moveTo(target, false);
  }

  private moveTo({ tile, direction }: Target, jumped: boolean): MoveResult {
    const from = { x: this.player.x, y: this.player.y };
    this.jump = null;
    this.player.x = tile.x;
    this.player.y = tile.y;
    this.player.combo++;
    this.player.bestCombo = Math.max(this.player.bestCombo, this.player.combo);
    this.stats.moves++;

    const finished = isFinish(this.map, this.player);
    if (finished) this.stats.finishedAt = this.now();
    this.refreshTargets();
    return { kind: "move", letter: tile.letter, direction, from, jumped, finished };
  }

  private failJump(tile: FloorTile, reason: JumpFail["reason"]): JumpFail {
    this.jump = null;
    this.stats.jumpFails++;
    this.player.combo = 0;
    return { kind: "jump-fail", reason, tile };
  }

  private refreshTargets(): void {
    this.targets = this.finished ? [] : getTargets(this.map, this.player);
  }
}
