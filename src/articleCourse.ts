import { KINDS, floorRow, mulberry32, opensForward, range, shuffled, tryPlace, type Rng } from "./generator";
import { getTargets, getTile, isBarrier, isWalkable } from "./map";
import { MAP_WIDTH, type Course, type FloorTile, type GameMap, type Obstacle, type Point, type Target } from "./types";

/** Rows that exist ahead of the player. */
const ROWS_AHEAD = 3;
/** Rows behind the player that are still drawn. */
const ROWS_BEHIND = 6;
/** Chance for a tile inside a word to hold an obstacle. */
const DENSITY = 0.3;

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
 * A run that writes an article (issue #8). How many letters the player has used
 * when they reach a tile depends on the way they took, so a finished map can't
 * spell a text. Floor and obstacles are laid a few rows ahead instead, and the
 * tiles next to the player get their letters on arrival: one is the next letter
 * of the article, the others are wrong.
 *
 * The run never gets stuck: used floor is closed, so within a row the player
 * keeps going the same way, and both ends of every stretch of floor lead forward.
 */
export class ArticleCourse implements Course {
  readonly keys = /^[A-Z ,.]$/;
  readonly rows = Infinity;
  readonly written: Written[] = [];
  private rng!: Rng;
  private map!: GameMap;
  private pos!: Point;
  /** Index in the text of the next character to type. */
  private next = 0;
  private targets: Target[] = [];
  private lastKey = "";

  constructor(readonly text: string, private seed: number) {
    this.restart();
  }

  restart(): Point {
    this.rng = mulberry32(this.seed);
    const start = { x: Math.floor(MAP_WIDTH / 2), y: 0 };
    this.map = { seed: this.seed, width: MAP_WIDTH, length: 1, tiles: floorRow(0), start, finish: { x: start.x, y: Infinity } };
    this.pos = start;
    this.next = 0;
    this.lastKey = "";
    this.written.length = 0;
    this.targets = this.layTargets();
    return start;
  }

  get tiles(): readonly FloorTile[] {
    return this.map.tiles.slice(Math.max(0, this.pos.y - ROWS_BEHIND) * MAP_WIDTH);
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

  /** The text itself marks the end, so there is no line on the floor. */
  isFinishLine(): boolean {
    return false;
  }

  targetsFrom(): Target[] {
    return this.targets;
  }

  moved({ tile, landing }: Target): boolean {
    this.write(tile, tile.letter === this.nextKey ? "correct" : "wrong");
    this.next++;
    this.lastKey = tile.letter;

    for (const target of this.targets) target.tile.letter = "";
    const left = getTile(this.map, this.pos.x, this.pos.y)!;
    left.type = "closed";
    left.letter = "";
    if (this.lastKey in WORD_END) {
      if (this.nextKey === " ") this.fillIn();
    } else if (isBarrier(tile) && !(this.nextKey in WORD_END)) {
      // A symbol is never filled in: the player still has to pick its obstacle.
      landing.letter = this.nextKey;
      landing.filled = true;
      this.fillIn();
    }
    this.pos = { x: landing.x, y: landing.y };
    const finished = this.next >= this.text.length;
    this.targets = finished ? [] : this.layTargets();
    return finished;
  }

  fell({ tile }: Target): void {
    this.write(tile, "extra");
  }

  bumped({ tile }: Target): void {
    this.write(tile, "extra");
  }

  private fillIn(): void {
    this.written.push({ char: this.text.charAt(this.next), kind: "auto" });
    this.next++;
  }

  /** The key for the next character, "" at the end. */
  private get nextKey(): string {
    return this.text.charAt(this.next).toUpperCase();
  }

  /** Case follows the article, so the player never needs Shift. */
  private write(tile: FloorTile, kind: Written["kind"]): void {
    const isCapital = /[A-Z]/.test(this.text.charAt(this.next));
    this.written.push({ char: isCapital ? tile.letter : tile.letter.toLowerCase(), kind });
  }

  private layTargets(): Target[] {
    return this.nextKey in WORD_END ? this.layWordEnd() : this.layLetters();
  }

  private layLetters(): Target[] {
    this.layRows(this.pos.y + ROWS_AHEAD);
    const targets = getTargets(this.map, this.pos);

    // Holes only ever hold wrong letters. The second of a double letter goes on
    // plain floor when there is any, since a ×2 would make it three taps in a row.
    const safe = targets.filter((t) => t.tile.type !== "trap");
    const plain = safe.filter((t) => !isBarrier(t.tile));
    const right = this.pick(this.nextKey === this.lastKey && plain.length ? plain : safe);
    right.tile.letter = this.nextKey;

    // Wrong letters come from the article, so rare ones don't give themselves
    // away, and never repeat the last key, so an extra tap can't move on.
    const taken = new Set([this.nextKey, this.lastKey]);
    for (const { tile } of targets) {
      if (tile === right.tile) continue;
      const isFree = (letter: string) => /[A-Z]/.test(letter) && !taken.has(letter);
      const fromText = [...this.text.toUpperCase()].filter(isFree);
      tile.letter = this.pick(fromText.length ? fromText : [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].filter(isFree));
      taken.add(tile.letter);
    }
    return targets;
  }

  /** The three obstacles side by side in the next row, with clear floor behind them. */
  private layWordEnd(): Target[] {
    const { map, pos } = this;
    const y = pos.y + 1;
    map.tiles.length = y * MAP_WIDTH; // the word ended here, so what was laid ahead goes
    map.tiles.push(...floorRow(y), ...floorRow(y + 1));
    map.length = y + 2;
    this.layRows(pos.y + ROWS_AHEAD);

    const firstLane = Math.min(Math.max(pos.x - 1, 0), MAP_WIDTH - WORD_END_KEYS.length);
    const keys = shuffled(WORD_END_KEYS, this.rng);
    const targets: Target[] = [];
    for (const x of range(0, MAP_WIDTH)) {
      const tile = getTile(map, x, y)!;
      const key = keys[x - firstLane];
      if (key === undefined) {
        tile.type = "blocked";
        continue;
      }
      tile.type = "special";
      tile.obstacle = WORD_END[key];
      tile.letter = key;
      targets.push({ direction: "forward", tile, landing: getTile(map, x, y + 1)!, solid: key !== this.nextKey });
    }
    return targets;
  }

  /** Lay floor with obstacles up to row `last`. */
  private layRows(last: number): void {
    const { map, rng } = this;
    while (map.length <= last) {
      const y = map.length++;
      map.tiles.push(...floorRow(y));
      for (const x of shuffled(range(0, MAP_WIDTH), rng)) {
        if (rng() < DENSITY) shuffled(KINDS, rng).some((kind) => tryPlace(map, x, y, kind, stretchEndsOpen));
      }
    }
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.rng() * items.length)];
  }
}

/** Whether the first and last tile of every stretch of floor in a row lead forward. */
function stretchEndsOpen(map: GameMap, y: number): boolean {
  const isFloor = (x: number) => isWalkable(getTile(map, x, y));
  return range(0, MAP_WIDTH).every((x) => !isFloor(x) || (isFloor(x - 1) && isFloor(x + 1)) || opensForward(map, x, y));
}
