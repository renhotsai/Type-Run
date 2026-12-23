import { element } from "./dom";
import { formatCost } from "./format";
import type { KeyPress } from "./game";
import { ServerError, fetchTop, postRun } from "./leaderboardApi";
import { MAX_NAME_LENGTH, TOP_SIZE, cleanName, type Entry, type Ticket } from "./leaderboardTypes";
import { lastName, playerId } from "./player";

/** Before the name field takes the keyboard, so the last keys of the run don't end up in it. */
const FOCUS_DELAY_MS = 900;

export interface FinishedRun {
  board: string;
  cost: number;
  log: readonly KeyPress[];
  /** Null when the server couldn't be reached before the run. */
  ticket: Ticket | null;
}

/** The board on the finish screens: the best runs, and a form to post this one. */
export class Leaderboard {
  /** Goes up whenever the board shows something else, so late answers are dropped. */
  private turn = 0;
  private form: HTMLFormElement | null = null;
  private input = document.createElement("input");
  private note = element("p", "board-note");
  private list = element("ol", "board-list");

  constructor(
    private root: HTMLElement,
    /** The run was posted, so the keyboard can go back to the game. */
    private onPosted: () => void,
  ) {}

  /** The run still waits for a name. */
  get asksName(): boolean {
    return this.form !== null;
  }

  focus(): void {
    this.input.focus();
  }

  show(run: FinishedRun): void {
    const turn = ++this.turn;
    this.form = run.ticket ? this.nameForm(run, run.ticket) : null;
    this.note.textContent = run.ticket ? "" : "Couldn't reach the leaderboard before this run, so it doesn't count. Go again!";
    this.list.replaceChildren();
    this.root.replaceChildren(element("h3", "", "Top 10"), ...(this.form ? [this.form] : []), this.note, this.list);
    if (this.form) window.setTimeout(() => turn === this.turn && this.asksName && this.focus(), FOCUS_DELAY_MS);
    fetchTop(run.board)
      // The answer to the post is newer than this one.
      .then((entries) => turn === this.turn && this.showList(run.board, entries))
      .catch(() => {
        if (turn === this.turn && !this.note.textContent) this.note.textContent = "Couldn't load the leaderboard.";
      });
  }

  close(): void {
    this.turn++;
    this.form = null;
    this.root.replaceChildren();
  }

  private nameForm(run: FinishedRun, ticket: Ticket): HTMLFormElement {
    const input = (this.input = document.createElement("input"));
    input.value = lastName();
    input.placeholder = "Your name";
    input.setAttribute("aria-label", "Your name");
    input.autocomplete = "off";
    input.spellcheck = false;
    const button = element("button", "primary", "Post it");
    const form = element("form", "board-form", input, button);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (button.disabled) return;
      const name = cleanName(input.value);
      if (!name) {
        this.note.textContent = input.value.trim() ? `${MAX_NAME_LENGTH} characters at most, please.` : "Even legends need a name.";
        return;
      }
      button.disabled = true;
      this.note.textContent = "Posting...";
      void this.post(run, ticket, name).finally(() => (button.disabled = false));
    });
    return form;
  }

  private async post(run: FinishedRun, ticket: Ticket, name: string): Promise<void> {
    const turn = this.turn;
    try {
      const entries = await postRun({ board: run.board, ticket: ticket.id, player: playerId(name), name, log: [...run.log] });
      if (turn !== this.turn) return;
      this.turn++;
      this.endForm();
      this.showList(run.board, entries);
      const you = entries.find((entry) => entry.you);
      if (you) {
        this.note.textContent = you.cost < run.cost ? `Your best is still ${formatCost(run.board, you.cost)}, #${you.rank}.` : `You're #${you.rank}!`;
      }
      this.onPosted();
    } catch (error) {
      if (turn !== this.turn) return;
      const status = error instanceof ServerError ? error.status : 0;
      if (status === 400 || status === 409 || status === 422) {
        this.endForm();
        this.note.textContent =
          status === 409 ? "This run was posted already, or it waited too long." : "The referee couldn't make sense of this run. Go again!";
        this.onPosted();
      } else {
        this.note.textContent = "That didn't go through. Try again?";
      }
    }
  }

  private endForm(): void {
    this.form?.remove();
    this.form = null;
  }

  private showList(board: string, entries: readonly Entry[]): void {
    if (!entries.length && !this.note.textContent) this.note.textContent = "Nobody here yet. Be the first!";
    this.list.replaceChildren(...boardRows(board, entries));
  }
}

/** The top of a board. A player further down is told their place in a note. */
export function boardRows(board: string, entries: readonly Entry[]): HTMLElement[] {
  return entries
    .filter((entry) => entry.rank <= TOP_SIZE)
    .map(({ rank, name, cost, you }) =>
      element(
        "li",
        you ? "you" : "",
        element("span", "board-rank", String(rank)),
        element("span", "board-name", name),
        element("span", "board-result", formatCost(board, cost)),
      ),
    );
}
