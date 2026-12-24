import { ArticleCourse } from "./articleCourse.js";
import { ARTICLES } from "./articles.js";
import { Game, type KeyPress } from "./game.js";
import { generateScoreMap } from "./generator.js";
import { mapCourse } from "./map.js";
import { SCORE_RUN_MS } from "./scoring.js";

/** The board of Easy Score. The other boards are named after their article. */
export const SCORE_BOARD = "score";

/**
 * Results of different versions are never ranked together. Raise the one of the boards
 * hit by a change that gives the same keys another result: rules, points, map
 * generation, article texts. The others keep their results.
 */
const SCORE_RULES = 1;
const ARTICLE_RULES = 2;

export function rulesVersion(board: string): number {
  return board === SCORE_BOARD ? SCORE_RULES : ARTICLE_RULES;
}

/** Far beyond the fastest typists, so only a program or a forged log gets there. */
const MAX_KEYS_PER_SECOND = 25;
/** Enough keys to judge the speed by; shorter bursts can be quicker. */
const MIN_KEYS_FOR_SPEED = 25;

export function isBoard(board: string): boolean {
  return board === SCORE_BOARD || ARTICLES.some((a) => a.id === board);
}

/** What a finished run is ranked by, less is better: milliseconds, or points below zero. */
export function costOf(board: string, game: Game): number {
  return board === SCORE_BOARD ? 0 - game.player.score : game.raceMs;
}

/** Play the keys again on the map of the seed. Null when they aren't a whole, possible run. */
export function replay(board: string, seed: number, log: readonly KeyPress[]): Game | null {
  const game = gameFor(board, seed);
  if (!game || !log.length || log[0].at !== 0) return null;
  let last = 0;
  for (const { key, at } of log) {
    if (at < last || game.handleLetter(key, at).kind === "ignored") return null;
    last = at;
  }
  if (game.timeLimitMs !== null) game.update(game.timeLimitMs);
  if (!game.finished) return null;
  const isTooFast = log.length >= MIN_KEYS_FOR_SPEED && log.length > (game.elapsedMs / 1000) * MAX_KEYS_PER_SECOND;
  return isTooFast ? null : game;
}

function gameFor(board: string, seed: number): Game | null {
  const clock = () => 0; // every key brings its own time
  if (board === SCORE_BOARD) return new Game(mapCourse(generateScoreMap(seed)), clock, SCORE_RUN_MS);
  const article = ARTICLES.find((a) => a.id === board);
  return article ? new Game(new ArticleCourse(article.text, seed), clock) : null;
}
