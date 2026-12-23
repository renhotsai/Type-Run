import { isBarrier } from "./map.js";
import { MISTAKE_MS, MISTAKE_POINTS, pointsFor } from "./scoring.js";
import type { Course, Direction, FloorTile, PlayerState, SpecialAction, Target } from "./types.js";

/** Keyboard lock after falling into a trap hole. The run timer keeps going. */
export const TRAP_LOCK_MS = 3000;

export type JumpFail = { kind: "jump-fail"; reason: "wrong-key" | "timeout"; tile: FloorTile };

export type TimeUp = { kind: "time-up" };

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
  | { kind: "jump-start"; tile: FloorTile }
  | JumpFail
  | TimeUp;

/** A key that counted, and when: milliseconds after the first one. */
export interface KeyPress {
  key: string;
  at: number;
}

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
 * Only a trap hole locks input.
 */
export class Game {
  player!: PlayerState;
  stats!: RunStats;
  /** Every key of the run without the ignored ones, enough to play it again (see replay.ts). */
  log!: KeyPress[];
  private targets: Target[] = [];
  private jump: { target: Target; startedAt: number } | null = null;
  private lockedUntil = -Infinity;

  constructor(
    readonly course: Course,
    /** Whole milliseconds, so the times in the log are exact. */
    private now: () => number = () => Math.round(performance.now()),
    /** Ends the run this long after the first key; null to run until the finish line. */
    readonly timeLimitMs: number | null = null,
  ) {
    this.reset();
  }

  reset(): void {
    const start = this.course.restart();
    this.player = { x: start.x, y: start.y, score: 0, combo: 0, bestCombo: 0 };
    this.stats = { moves: 0, misses: 0, falls: 0, jumpFails: 0, startedAt: null, finishedAt: null };
    this.log = [];
    this.jump = null;
    this.lockedUntil = -Infinity;
    this.refreshTargets();
  }

  get finished(): boolean {
    return this.stats.finishedAt !== null;
  }

  /** Time since the first key, without penalties. */
  get elapsedMs(): number {
    const { startedAt, finishedAt } = this.stats;
    return startedAt === null ? 0 : (finishedAt ?? this.now()) - startedAt;
  }

  get mistakes(): number {
    return this.stats.misses + this.stats.jumpFails + this.course.typos;
  }

  /** The result of a Race: time with the penalties added. */
  get raceMs(): number {
    return this.elapsedMs + this.mistakes * MISTAKE_MS;
  }

  private get rightKeys(): number {
    return this.log.length - this.mistakes - this.stats.falls;
  }

  /** Right keys out of all keys, 0 to 1. */
  get accuracy(): number {
    return this.log.length ? this.rightKeys / this.log.length : 1;
  }

  /** Right keys per minute. */
  get cpm(): number {
    return this.elapsedMs ? this.rightKeys / (this.elapsedMs / 60_000) : 0;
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

  /** Call every frame: ends the run when time is up, and fails a pending jump once its time window has passed. */
  update(at = this.now()): JumpFail | TimeUp | null {
    const { startedAt } = this.stats;
    if (this.timeLimitMs !== null && startedAt !== null && !this.finished && at - startedAt >= this.timeLimitMs) {
      const end = startedAt + this.timeLimitMs;
      // A jump that failed before the end counts, even when no frame came in between.
      if (this.jump && end - this.jump.startedAt > this.course.jumpWindowMs) this.failJump(this.jump.target.tile, "timeout");
      this.stats.finishedAt = end;
      this.jump = null;
      this.refreshTargets();
      return { kind: "time-up" };
    }
    if (!this.jump || at - this.jump.startedAt <= this.course.jumpWindowMs) return null;
    return this.failJump(this.jump.target.tile, "timeout");
  }

  /** The outcome depends only on the keys and `at`, never on how often update() ran in between. */
  handleLetter(raw: string, at = this.now()): MoveResult {
    const letter = raw.toUpperCase();
    if (!this.course.keys.test(letter) || this.finished || at < this.lockedUntil) return { kind: "ignored" };

    this.stats.startedAt ??= at;
    const expired = this.update(at);
    if (expired?.kind === "time-up") return expired;
    this.log.push({ key: letter, at: at - this.stats.startedAt });

    if (this.jump) {
      const { target } = this.jump;
      const second = this.course.jumpKey(target.tile) ?? target.tile.letter;
      return second === letter ? this.moveTo(target, at) : this.failJump(target.tile, "wrong-key");
    }

    const target = this.targets.find((t) => t.tile.letter === letter);
    if (!target) {
      this.stats.misses++;
      this.punish();
      return { kind: "miss", letter };
    }

    const { tile } = target;
    if (tile.type === "trap") {
      // The player drops in and is put back on the tile they came from, so the
      // logical position never changes.
      this.stats.falls++;
      this.player.combo = 0;
      this.lockedUntil = at + (this.course.trapLockMs ?? TRAP_LOCK_MS);
      this.course.fell(target);
      return { kind: "fall", tile };
    }
    if (isBarrier(tile)) {
      this.jump = { target, startedAt: at };
      return { kind: "jump-start", tile };
    }
    return this.moveTo(target, at);
  }

  private moveTo(target: Target, at: number): MoveResult {
    const { tile, landing, direction } = target;
    const letter = tile.letter; // the course may relabel the tile once it is used
    const from = { x: this.player.x, y: this.player.y };
    this.jump = null;
    this.player.x = landing.x;
    this.player.y = landing.y;
    // Steps to the side earn nothing, or going back and forth would.
    const rows = landing.y - from.y;
    if (rows > 0) {
      this.player.combo++;
      this.player.bestCombo = Math.max(this.player.bestCombo, this.player.combo);
      this.player.score += pointsFor(rows, this.player.combo);
    }
    this.stats.moves++;

    const finished = this.course.moved(target);
    if (finished) this.stats.finishedAt = at;
    this.refreshTargets();
    return { kind: "move", letter, direction, from, action: tile.obstacle?.action ?? "none", finished };
  }

  private failJump(tile: FloorTile, reason: JumpFail["reason"]): JumpFail {
    this.jump = null;
    this.stats.jumpFails++;
    this.punish();
    return { kind: "jump-fail", reason, tile };
  }

  private punish(): void {
    this.player.combo = 0;
    this.player.score = Math.max(0, this.player.score - MISTAKE_POINTS);
  }

  private refreshTargets(): void {
    this.targets = this.finished ? [] : this.course.targetsFrom(this.player);
  }
}
