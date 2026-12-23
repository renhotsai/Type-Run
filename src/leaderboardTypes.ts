import type { KeyPress } from "./game.js";

/** What the game and the server send each other. */

/** Leave to run one ranked run, on the map of this seed. */
export interface Ticket {
  id: string;
  seed: number;
}

export interface Entry {
  rank: number;
  name: string;
  cost: number;
  /** The player who asked. */
  you: boolean;
}

export interface Submission {
  board: string;
  ticket: string;
  /** Random id kept in the player's browser. Never sent to anyone else. */
  player: string;
  name: string;
  log: KeyPress[];
}

/** Says who is asking for a board. Not in the address, which ends up in logs. */
export const PLAYER_HEADER = "X-Player";

/** From getting a ticket to posting its run. */
export const TICKET_LIFE_MS = 6 * 3_600_000;
export const MAX_NAME_LENGTH = 12;
export const TOP_SIZE = 10;

/** One line of visible text, or null when nothing is left or it is too long. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize("NFC").replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800]/gu, "").replace(/\s+/gu, " ").trim();
  const { length } = [...name];
  return length >= 1 && length <= MAX_NAME_LENGTH ? name : null;
}
