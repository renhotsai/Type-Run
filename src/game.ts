import { getTargets, isFinish } from "./map";
import type { Direction, GameMap, PlayerState, Target } from "./types";

export type MoveResult =
  | { kind: "ignored" }
  | { kind: "miss"; letter: string }
  | { kind: "move"; letter: string; direction: Direction; from: { x: number; y: number }; finished: boolean };

export interface RunStats {
  moves: number;
  misses: number;
  startedAt: number | null;
  finishedAt: number | null;
}

/**
 * Pure game logic, no DOM. Position updates immediately on a correct letter
 * (design doc §5.4); rendering animates afterwards and never gates input.
 * Scoring and penalties are placeholders until the scoring step.
 */
export class Game {
  readonly map: GameMap;
  player!: PlayerState;
  stats!: RunStats;
  private targets: Target[] = [];

  constructor(map: GameMap, private now: () => number = () => performance.now()) {
    this.map = map;
    this.reset();
  }

  reset(): void {
    this.player = { x: this.map.start.x, y: this.map.start.y, score: 0, combo: 0, bestCombo: 0 };
    this.stats = { moves: 0, misses: 0, startedAt: null, finishedAt: null };
    this.refreshTargets();
  }

  get finished(): boolean {
    return this.stats.finishedAt !== null;
  }

  /** Current legal next steps, each with a unique letter. */
  getTargets(): readonly Target[] {
    return this.targets;
  }

  handleLetter(raw: string): MoveResult {
    const letter = raw.toUpperCase();
    if (!/^[A-Z]$/.test(letter) || this.finished) return { kind: "ignored" };

    this.stats.startedAt ??= this.now();
    const target = this.targets.find((t) => t.tile.letter === letter);

    if (!target) {
      this.stats.misses++;
      this.player.combo = 0;
      return { kind: "miss", letter };
    }

    // Phase 3 hook: if target.tile.obstacle?.enabled, resolve the special
    // action here and return a failure without moving.
    const from = { x: this.player.x, y: this.player.y };
    this.player.x = target.tile.x;
    this.player.y = target.tile.y;
    this.player.combo++;
    this.player.bestCombo = Math.max(this.player.bestCombo, this.player.combo);
    this.stats.moves++;

    const finished = isFinish(this.map, this.player);
    if (finished) this.stats.finishedAt = this.now();
    this.refreshTargets();
    return { kind: "move", letter, direction: target.direction, from, finished };
  }

  private refreshTargets(): void {
    this.targets = this.finished ? [] : getTargets(this.map, this.player);
  }
}
