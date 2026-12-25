import type { Game, MoveResult } from "./game";
import { mapCourse, parseMap } from "./map";
import type { Course, FloorTile } from "./types";

/**
 * The first run of a new player (issue #23): every obstacle once, one at a time, and
 * no way around the ones with a key of their own. The air conditioners leave only
 * the lanes that lead straight to the holes.
 */
const ROWS = [
  "B  K  S  M  D",
  "F  L  A  P  G",
  "C  R  E  H  W",
  "J2 T2 O2 N2 U2",
  "D  S  K  B  M",
  "P  G  F  L  A",
  "=  =  =  =  =",
  "H  W  C  R  E",
  "N  U  J  T  O",
  "-  -  -  -  -",
  "B  M  D  S  K",
  "L  A  P  G  F",
  "_  _  _  _  _",
  "R  E  H  W  C",
  "T  Oo N  Uo J",
  "S  K  B  M  D",
  "G  F  L  A  P",
  "#  W  #  R  #",
  "O  N  U  J  T",
  "M  D  S  K  B",
  "A  P  G  F  L",
];

/** What the player reads from each row on. Keys stand in [brackets]. */
const TIPS: ReadonlyArray<readonly [row: number, tip: string]> = [
  [0, "See the glowing letters? Type one on your keyboard!"],
  [1, "That's it! Letters take you forward, left or right."],
  [2, "Air conditioners won't budge. Go around!"],
  [4, "Holes ahead! Never type a letter in a hole."],
  [7, "Mind the gap! Hit [Space] to leap across."],
  [9, "Nice leap! Low pipe ahead, keep going."],
  [10, "Hit comma [,] to slide under the pipe."],
  [12, "Smooth! Wall ahead, keep going."],
  [13, "Hit period [.] to climb the wall."],
  [15, "Up and over! Last trick: the hurdle."],
  [16, "Type the hurdle's letter twice, fast!"],
  [18, "You've got it! Run to the finish!"],
  [20, "You're ready. Go get 'em!"],
];

export function tutorialMap() {
  return parseMap(ROWS, { x: 2, y: 0 });
}

/** Holes play out as in a real run, but never lock the keyboard. */
export function tutorialCourse(): Course {
  return Object.assign(mapCourse(tutorialMap()), { neverLocks: true });
}

export function tipAt(row: number): string {
  return TIPS.filter(([from]) => from <= row).at(-1)![1];
}

/** What to tell the player after a key, or null to leave the tip as it is. */
export function tipAfter(result: MoveResult, game: Game): string | null {
  switch (result.kind) {
    case "move":
      return tipAt(game.player.y);
    case "miss":
      return `Not that one. ${whatToType(game)}`;
    case "crash":
      if (result.reason === "obstacle") return `Bonk! ${typeTile(result.tile)}`;
      return `${result.reason === "timeout" ? "Too slow!" : "Wrong key!"} ${typeTile(result.tile)}`;
    case "fall":
      return "Whoops! In a real run, a hole freezes your keyboard for 2 seconds. Go around!";
    default:
      return null;
  }
}

function whatToType(game: Game): string {
  const targets = game.getTargets().filter(({ tile }) => tile.type !== "trap");
  const obstacle = targets.find(({ tile }) => tile.obstacle);
  if (obstacle) return typeTile(obstacle.tile);
  const keys = targets.map(({ tile }) => `[${tile.letter}]`);
  return `Try ${keys.join(", ").replace(/, ([^,]*)$/, " or $1")}.`;
}

function typeTile({ letter, obstacle }: FloorTile): string {
  if (obstacle?.type === "high_barrier") return `Type [${letter}] twice, fast!`;
  return `Hit ${{ " ": "[Space]", ",": "comma [,]", ".": "period [.]" }[letter]}!`;
}

const KEY = "type-run-tutorial";

/** Whether this browser has shown the tutorial. Without storage it counts as seen, or it would come back on every visit. */
export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

export function rememberTutorial(): void {
  try {
    localStorage.setItem(KEY, "seen");
  } catch {
    // tutorialSeen() can't read it either
  }
}
