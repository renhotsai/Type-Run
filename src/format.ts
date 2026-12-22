import { SCORE_BOARD } from "./replay";

/** Rounded as a whole number, so a time and its parts always add up. */
export const seconds = (ms: number): string => (Math.round(ms / 10) / 100).toFixed(2);

/** A result as costOf gives it: points on the Score board, time on the others. */
export function formatCost(board: string, cost: number): string {
  return board === SCORE_BOARD ? `${0 - cost} pts` : `${seconds(cost)} s`;
}
