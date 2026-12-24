/** Points for every row forward, before the combo multiplier. */
export const POINTS_PER_ROW = 10;
/** What a mistake costs: points in Score, time in Race. A hole or a crash costs its keyboard lock instead. */
export const MISTAKE_POINTS = 10;
export const MISTAKE_MS = 500;
/** Length of a Score run. */
export const SCORE_RUN_MS = 60_000;

/** Design doc §6.1: steps forward in a row without a mistake → multiplier. */
const MULTIPLIERS = [
  [30, 2],
  [20, 1.8],
  [10, 1.5],
  [5, 1.2],
] as const;

export function comboMultiplier(combo: number): number {
  return MULTIPLIERS.find(([from]) => combo >= from)?.[1] ?? 1;
}

/** `combo` includes the step that earns the points. */
export function pointsFor(rows: number, combo: number): number {
  return Math.round(rows * POINTS_PER_ROW * comboMultiplier(combo));
}
