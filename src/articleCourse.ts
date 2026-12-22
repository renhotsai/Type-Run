import { mulberry32, range, shuffled, type Rng } from "./generator";
import { SYMBOL_OBSTACLES, getTile, isBarrier } from "./map";
import { MAP_WIDTH, type Course, type Direction, type FloorTile, type GameMap, type Point, type Target } from "./types";

/** Rows around the player that are drawn; a long article has hundreds. */
const DRAWN_BEHIND = 8; // the camera stops at the end while the player walks on
const DRAWN_AHEAD = 12;

/** Chances inside a word: a hole or a block on a wrong letter, a ×2 barrier on any. */
const HOLE_CHANCE = 0.22;
const BLOCK_CHANCE = 0.18;
const BARRIER_CHANCE = 0.12;

/**
 * Three keys fill a row, each on one of these groups of columns. Any three columns
 * side by side hold every group exactly once. At the edge the player reaches only
 * two, which miss the middle column.
 */
const COLUMN_GROUPS: ReadonlyArray<readonly number[]> = [[2], [1, 4], [0, 3]];
const MIDDLE = COLUMN_GROUPS[0];

/** What stands at the end of a word, by the key that gets past it. */
const WORD_END = SYMBOL_OBSTACLES;
const WORD_END_KEYS = Object.keys(WORD_END);

/**
 * One character the player wrote.
 *  - wrong: stands in for the right letter
 *  - extra: a fall; the right character still has to follow
 *  - auto: filled in for the player: the space after a comma or period
 */
export interface Written {
  char: string;
  kind: "correct" | "wrong" | "extra" | "auto";
}

/**
 * A run that writes an article (issue #8). The whole course is laid before the
 * start, so the player can read ahead. Every key goes one row forward (ahead
 * left, straight, ahead right; only two of these at the edge), which ties each row to one character of the
 * article whatever way the player takes: a row of letters per letter, and at a
 * word's end a row of obstacles with a row of clear floor to land on.
 */
export class ArticleCourse implements Course {
  readonly keys = /^[A-Z ,.]$/;
  /** Two different keys take longer than a double tap. */
  readonly jumpWindowMs = 1000;
  readonly written: Written[] = [];
  private map: GameMap;
  /** Index in the text of the character each row asks for; -1 for clear floor. */
  private charAtRow: number[] = [];
  /** While laying the course: the column of a player who has made no mistake so far. */
  private flawlessX = Math.floor(MAP_WIDTH / 2);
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
    for (const x of reachFrom(pos.x)) {
      const direction: Direction = x < pos.x ? "left" : x > pos.x ? "right" : "forward";
      const tile = getTile(this.map, x, pos.y + 1);
      if (!tile || tile.type === "blocked") continue;
      if (tile.type === "trap") {
        targets.push({ direction, tile, landing: getTile(this.map, pos.x, pos.y)! });
      } else if (tile.obstacle) {
        targets.push({ direction, tile, landing: getTile(this.map, tile.x, tile.y + 1)! });
      } else {
        targets.push({ direction, tile, landing: tile });
      }
    }
    return targets;
  }

  /** The letter behind it, so a jump types the word like any other two steps. */
  jumpKey(barrier: FloorTile): string {
    return getTile(this.map, barrier.x, barrier.y + 1)!.letter;
  }

  moved({ tile, landing }: Target): boolean {
    this.write(tile, tile.letter === this.keyAt(tile.y) ? "correct" : "wrong");
    const after = this.charAtRow[tile.y] + 1;
    if (isBarrier(tile)) {
      this.write(landing, "correct");
    } else if (tile.letter in WORD_END && this.text[after] === " ") {
      this.written.push({ char: " ", kind: "auto" });
    }
    this.pos = { x: landing.x, y: landing.y };
    return this.pos.y === this.map.finish.y;
  }

  fell({ tile }: Target): void {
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

  /** Put the right key on its columns and two wrong ones on the others. */
  private fillKeys(row: FloorTile[], right: string, wrong: readonly string[], columns: readonly number[]): void {
    for (const x of columns) row[x].letter = right;
    COLUMN_GROUPS.filter((group) => group !== columns).forEach((group, i) => {
      for (const x of group) row[x].letter = wrong[i];
    });
  }

  /**
   * The column groups the right key can go on. A player without mistakes can always
   * reach it; one who got to the edge by a typo may have to make another.
   */
  private rightColumns(): Array<readonly number[]> {
    return COLUMN_GROUPS.filter((group) => group !== MIDDLE || !isEdge(this.flawlessX));
  }

  /** The step of the player without mistakes: the one right key within reach. */
  private stepFlawless(columns: readonly number[]): void {
    this.flawlessX = reachFrom(this.flawlessX).find((x) => columns.includes(x))!;
  }

  private layLetters(i: number, rng: Rng): void {
    const row = this.addRow(i);
    const { y } = row[0];
    const below = range(0, MAP_WIDTH).map((x) => getTile(this.map, x, y - 1)!);
    const right = this.keyAt(y);

    // A jump is finished with the letter it lands on, so that has to be the right one.
    const landings = below.filter(isBarrier).map((t) => t.x);
    const columns = pick(this.rightColumns().filter((group) => landings.every((x) => group.includes(x))), rng);
    this.stepFlawless(columns);

    // Wrong letters come from the article, so rare ones don't give themselves
    // away. They never repeat a key just typed, so an extra tap can't move on,
    // nor the letter that comes next: a letter seen in two rows running would
    // then always be the right one.
    const jumped = range(0, MAP_WIDTH).map((x) => getTile(this.map, x, y - 2)).filter(isBarrier);
    const taken = new Set([right, this.text.charAt(i + 1).toUpperCase(), ...below.map((t) => t.letter), ...jumped.map((t) => t?.letter)]);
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
    const isDouble = right === this.text.charAt(i - 1).toUpperCase();
    for (const tile of shuffled(row, rng)) {
      const roll = rng();
      const isRight = tile.letter === right;
      if (!isRight && roll < HOLE_CHANCE) {
        tile.type = "trap";
        if (!this.leavesChoice(row)) tile.type = "normal";
      } else if (!isRight && roll < HOLE_CHANCE + BLOCK_CHANCE) {
        tile.type = "blocked";
        if (this.leavesChoice(row)) tile.letter = "";
        else tile.type = "normal";
      } else if (roll > 1 - BARRIER_CHANCE && !endsWord && !landings.includes(tile.x) && !(isRight && isDouble)) {
        // Not on a word's last letter, where a symbol follows, nor on
        // the second of a double letter, to keep the same key from coming three times in a row.
        const barriers = [...row.filter(isBarrier), tile].map((t) => t.x);
        if (!this.rightColumns().some((group) => barriers.every((x) => group.includes(x)))) continue;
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
    const columns = pick(this.rightColumns(), rng);
    this.stepFlawless(columns);
    this.fillKeys(row, right, wrong, columns);
    for (const tile of row) {
      tile.type = "special";
      tile.obstacle = WORD_END[tile.letter];
    }
  }

  /**
   * From every column there is a way on that is neither blocked nor a hole, and
   * away from the edge at least two keys to choose from.
   */
  private leavesChoice(row: readonly FloorTile[]): boolean {
    return row.every(({ x }) => {
      const ahead = reachFrom(x).map((to) => row[to].type);
      const open = ahead.filter((type) => type !== "blocked");
      return open.length >= (isEdge(x) ? 1 : 2) && open.some((type) => type !== "trap");
    });
  }
}

/** The columns ahead a player can go to: at most one to the side. */
function reachFrom(x: number): number[] {
  return range(Math.max(x - 1, 0), Math.min(x + 2, MAP_WIDTH));
}

function isEdge(x: number): boolean {
  return x === 0 || x === MAP_WIDTH - 1;
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}
