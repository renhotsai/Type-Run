import { mulberry32, range, shuffled, type Rng } from "./generator";
import { getTile, isBarrier } from "./map";
import { MAP_WIDTH, type Course, type Direction, type FloorTile, type GameMap, type Obstacle, type Point, type Target } from "./types";

/** Rows around the player that are drawn; a long article has hundreds. */
const DRAWN_BEHIND = 6;
const DRAWN_AHEAD = 12;

/** Chances inside a word: a hole or a block on a wrong letter, a ×2 barrier on any. */
const HOLE_CHANCE = 0.22;
const BLOCK_CHANCE = 0.18;
const BARRIER_CHANCE = 0.12;

/**
 * Columns for the right key of a row. Either pair puts it within reach exactly
 * once, whichever column the player comes from.
 */
const RIGHT_COLUMNS = [
  [1, 4],
  [0, 3],
] as const;

const STEPS: ReadonlyArray<{ direction: Direction; dx: number }> = [
  { direction: "left", dx: -1 },
  { direction: "forward", dx: 0 },
  { direction: "right", dx: 1 },
];

/** What stands at the end of a word, by the key that gets past it. */
const WORD_END: Record<string, Obstacle> = {
  " ": { type: "ditch", action: "jump", enabled: true },
  ",": { type: "low_barrier", action: "slide", enabled: true },
  ".": { type: "wall", action: "climb", enabled: true },
};
const WORD_END_KEYS = Object.keys(WORD_END);

/**
 * One character the player wrote.
 *  - wrong: stands in for the right letter
 *  - extra: a fall or a wrong obstacle; the right character still has to follow
 *  - auto: filled in for the player: the space after a comma or period, and the
 *    letter a ×2 jump lands on
 */
export interface Written {
  char: string;
  kind: "correct" | "wrong" | "extra" | "auto";
}

/**
 * A run that writes an article (issue #8). The whole course is laid before the
 * start, so the player can read ahead. Every key goes one row forward (ahead
 * left, straight, ahead right), which ties each row to one character of the
 * article whatever way the player takes: a row of letters per letter, and at a
 * word's end a row of obstacles with a row of clear floor to land on.
 */
export class ArticleCourse implements Course {
  readonly keys = /^[A-Z ,.]$/;
  readonly written: Written[] = [];
  private map: GameMap;
  /** Index in the text of the character each row asks for; -1 for clear floor. */
  private charAtRow: number[] = [];
  private pos: Point;

  constructor(readonly text: string, seed: number) {
    const start = { x: Math.floor(MAP_WIDTH / 2), y: 0 };
    this.map = { seed, width: MAP_WIDTH, length: 0, tiles: [], start, finish: start };
    this.lay(mulberry32(seed));
    this.map.finish = { x: start.x, y: this.map.length - 1 };
    this.pos = start;
  }

  restart(): Point {
    this.pos = this.map.start;
    this.written.length = 0;
    for (const tile of this.map.tiles) delete tile.filled;
    return this.pos;
  }

  get rows(): number {
    return this.map.length;
  }

  get tiles(): readonly FloorTile[] {
    const from = Math.max(0, this.pos.y - DRAWN_BEHIND);
    return this.map.tiles.slice(from * MAP_WIDTH, (this.pos.y + DRAWN_AHEAD + 1) * MAP_WIDTH);
  }

  /** Index in the text of the next character to type; its length at the end. */
  get next(): number {
    return this.pos.y === this.map.finish.y ? this.text.length : this.charAtRow[this.pos.y + 1];
  }

  /** How much of the article is behind the player, 0 to 1. */
  get progress(): number {
    return this.next / this.text.length;
  }

  /** Correct characters out of everything the player wrote, 0 to 1. */
  get accuracy(): number {
    const typed = this.written.filter((w) => w.kind !== "auto");
    return typed.length ? typed.filter((w) => w.kind === "correct").length / typed.length : 1;
  }

  isFinishLine(tile: FloorTile): boolean {
    return tile.y === this.map.finish.y;
  }

  targetsFrom(pos: Point): Target[] {
    const targets: Target[] = [];
    for (const { direction, dx } of STEPS) {
      const tile = getTile(this.map, pos.x + dx, pos.y + 1);
      if (!tile || tile.type === "blocked") continue;
      if (tile.type === "trap") {
        targets.push({ direction, tile, landing: getTile(this.map, pos.x, pos.y)! });
      } else if (tile.obstacle) {
        const solid = tile.letter in WORD_END && tile.letter !== this.keyAt(tile.y);
        targets.push({ direction, tile, landing: getTile(this.map, tile.x, tile.y + 1)!, solid });
      } else {
        targets.push({ direction, tile, landing: tile });
      }
    }
    return targets;
  }

  moved({ tile, landing }: Target): boolean {
    this.write(tile, tile.letter === this.keyAt(tile.y) ? "correct" : "wrong");
    const after = this.charAtRow[tile.y] + 1;
    if (isBarrier(tile)) {
      this.written.push({ char: this.text[after], kind: "auto" });
      landing.filled = true;
    } else if (tile.letter in WORD_END && this.text[after] === " ") {
      this.written.push({ char: " ", kind: "auto" });
    }
    this.pos = { x: landing.x, y: landing.y };
    return this.pos.y === this.map.finish.y;
  }

  fell({ tile }: Target): void {
    this.write(tile, "extra");
  }

  bumped({ tile }: Target): void {
    this.write(tile, "extra");
  }

  /** The right key for a row. */
  private keyAt(y: number): string {
    return this.text.charAt(this.charAtRow[y]).toUpperCase();
  }

  /** Case follows the article, so the player never needs Shift. */
  private write(tile: FloorTile, kind: Written["kind"]): void {
    const isCapital = /[A-Z]/.test(this.text.charAt(this.charAtRow[tile.y]));
    this.written.push({ char: isCapital ? tile.letter : tile.letter.toLowerCase(), kind });
  }

  private lay(rng: Rng): void {
    this.addRow(-1);
    for (let i = 0; i < this.text.length; i++) {
      if (!(this.text[i] in WORD_END)) {
        this.layLetters(i, rng);
        continue;
      }
      this.layWordEnd(i, rng);
      this.addRow(-1);
      if (this.text[i] !== " " && this.text[i + 1] === " ") i++; // filled in for the player
    }
  }

  private addRow(char: number): FloorTile[] {
    const y = this.map.length++;
    const row = range(0, MAP_WIDTH).map((x): FloorTile => ({ id: `${x},${y}`, x, y, letter: "", type: "normal" }));
    this.map.tiles.push(...row);
    this.charAtRow.push(char);
    return row;
  }

  /**
   * Put the right key and two wrong ones in a row. One wrong key also stands
   * twice, so seeing a key twice gives nothing away. No key is ever within
   * reach twice.
   */
  private fillKeys(row: FloorTile[], right: string, wrong: readonly string[], columns: readonly number[]): void {
    const [low, high] = columns;
    for (const tile of row) {
      if (tile.x === low || tile.x === high) tile.letter = right;
      else tile.letter = tile.x === 2 ? wrong[0] : wrong[1];
    }
  }

  private layLetters(i: number, rng: Rng): void {
    const row = this.addRow(i);
    const { y } = row[0];
    const below = range(0, MAP_WIDTH).map((x) => getTile(this.map, x, y - 1)!);
    const right = this.keyAt(y);

    // A ×2 jump lands on the letter it fills in, so that has to be the right one.
    const landings = below.filter(isBarrier).map((t) => t.x);
    const columns = pick(RIGHT_COLUMNS.filter((c) => landings.every((x) => (c as readonly number[]).includes(x))), rng);

    // Wrong letters come from the article, so rare ones don't give themselves
    // away, and never repeat a key just typed, so an extra tap can't move on.
    const taken = new Set([right, ...[y - 1, y - 2].flatMap((r) => range(0, MAP_WIDTH).map((x) => getTile(this.map, x, r)?.letter))]);
    const wrong: string[] = [];
    for (let n = 0; n < 2; n++) {
      const isFree = (letter: string) => /[A-Z]/.test(letter) && !taken.has(letter);
      const fromText = [...this.text.toUpperCase()].filter(isFree);
      const letter = pick(fromText.length ? fromText : [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter(isFree), rng);
      wrong.push(letter);
      taken.add(letter);
    }
    this.fillKeys(row, right, wrong, columns);

    const endsWord = this.text[i + 1] in WORD_END;
    for (const tile of shuffled(row, rng)) {
      const roll = rng();
      const isRight = tile.letter === right;
      if (!isRight && roll < HOLE_CHANCE) {
        tile.type = "trap";
      } else if (!isRight && roll < HOLE_CHANCE + BLOCK_CHANCE) {
        tile.type = "blocked";
        if (this.leavesChoice(row)) tile.letter = "";
        else tile.type = "normal";
      } else if (roll > 1 - BARRIER_CHANCE && !endsWord && !landings.includes(tile.x)) {
        // Nothing is filled in for a symbol, so no barrier on a word's last letter.
        const barriers = [...row.filter(isBarrier), tile].map((t) => t.x);
        if (!RIGHT_COLUMNS.some((c) => barriers.every((x) => (c as readonly number[]).includes(x)))) continue;
        tile.type = "special";
        tile.obstacle = { type: "high_barrier", action: "jump", enabled: true };
      }
    }
  }

  /** The three obstacles side by side over the whole row. */
  private layWordEnd(i: number, rng: Rng): void {
    const row = this.addRow(i);
    const right = this.text[i];
    const wrong = shuffled(WORD_END_KEYS.filter((key) => key !== right), rng);
    this.fillKeys(row, right, wrong, pick(RIGHT_COLUMNS, rng));
    for (const tile of row) {
      tile.type = "special";
      tile.obstacle = WORD_END[tile.letter];
    }
  }

  /** From every column there are at least two keys to choose from. */
  private leavesChoice(row: readonly FloorTile[]): boolean {
    return row.every(({ x }) => row.filter((t) => Math.abs(t.x - x) <= 1 && t.type !== "blocked").length >= 2);
  }
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}
