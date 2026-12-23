import { ARTICLES, type Article, type ArticleLevel } from "./articles";
import { element } from "./dom";
import { formatCost } from "./format";
import { boardRows } from "./leaderboard";
import { fetchTop } from "./leaderboardApi";
import { TOP_SIZE } from "./leaderboardTypes";
import { SCORE_BOARD } from "./replay";

type Level = "easy" | ArticleLevel;

interface Board {
  id: string;
  level: Level;
  name: string;
  /** Null for the Score mode of Easy. */
  article: Article | null;
}

/** With the letters they have on the start screen. */
const LEVELS: ReadonlyArray<readonly [level: Level, key: string, name: string]> = [
  ["easy", "E", "Easy"],
  ["normal", "N", "Normal"],
  ["hard", "H", "Hard"],
  ["expert", "X", "Expert"],
];

/** In the order of the levels, so the arrow keys walk through all of them. Easy Race has no board. */
const BOARDS: readonly Board[] = [
  { id: SCORE_BOARD, level: "easy", name: "Score", article: null },
  ...LEVELS.flatMap(([level]) => ARTICLES.filter((a) => a.level === level).map((a) => ({ id: a.id, level, name: a.title, article: a }))),
];

/** All the leaderboards, one at a time: a level, then one of its texts. */
export class BoardsScreen {
  private current = BOARDS[0];
  /** Goes up whenever another board is shown, so late answers are dropped. */
  private turn = 0;
  private levels = element("div", "tabs");
  private boards = element("div", "tabs small");
  private note = element("p", "board-note");
  private list = element("ol", "board-list");
  private run = element("button", "primary", "Run this one");

  constructor(
    root: HTMLElement,
    private onRun: (article: Article | null) => void,
    /** Another board is shown, so a run that was about to start is off. */
    private onSwitch: () => void,
    onBack: () => void,
  ) {
    this.run.type = "button";
    this.run.addEventListener("click", () => this.onRun(this.current.article));
    const back = element("button", "secondary", "Back (Esc)");
    back.type = "button";
    back.addEventListener("click", onBack);
    this.levels.setAttribute("aria-label", "Level");
    this.boards.setAttribute("aria-label", "Text");
    for (const group of [this.levels, this.boards]) group.setAttribute("role", "group");
    const table = element("div", "boards-table", this.note, this.list);
    table.setAttribute("aria-live", "polite");
    root.replaceChildren(element("h2", "", "Leaderboards"), this.levels, this.boards, table, element("div", "actions", this.run, back));
  }

  /** The screen must be visible, for the focus. */
  open(): void {
    this.show(this.current);
    this.run.focus(); // so Enter runs
  }

  /** The letter of a level. */
  type(letter: string): void {
    const level = LEVELS.find(([, key]) => key === letter)?.[0];
    if (level && level !== this.current.level) this.showLevel(level);
  }

  /** To the next board or the one before, around the ends. */
  step(by: 1 | -1): void {
    this.show(BOARDS[(BOARDS.indexOf(this.current) + by + BOARDS.length) % BOARDS.length]);
  }

  /** Shown in place of the board while its run gets ready. */
  wait(message: string): void {
    this.turn++;
    this.list.replaceChildren();
    this.note.textContent = message;
  }

  private showLevel(level: Level): void {
    this.show(BOARDS.find((board) => board.level === level)!);
  }

  private show(board: Board): void {
    this.onSwitch();
    this.current = board;
    const turn = ++this.turn;
    // Replacing the tabs would drop the focus of someone who walks through them with Tab.
    const focused = [this.levels, this.boards].find((group) => group.contains(document.activeElement));
    this.levels.replaceChildren(...LEVELS.map(([level, key, name]) => this.tab(name, level === board.level, () => this.showLevel(level), key)));
    this.boards.replaceChildren(
      ...BOARDS.filter(({ level }) => level === board.level).map((other) => this.tab(other.name, other === board, () => this.show(other))),
    );
    focused?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();

    this.note.textContent = "Loading...";
    this.list.replaceChildren();
    fetchTop(board.id)
      .then((entries) => {
        if (turn !== this.turn) return;
        const you = entries.find((entry) => entry.you);
        this.note.textContent = !entries.length
          ? "Nobody here yet. Be the first!"
          : you && you.rank > TOP_SIZE
            ? `You're #${you.rank} with ${formatCost(board.id, you.cost)}.`
            : "";
        this.list.replaceChildren(...boardRows(board.id, entries));
      })
      .catch(() => {
        if (turn === this.turn) this.note.textContent = "Couldn't load this leaderboard. Check your connection and try again.";
      });
  }

  private tab(name: string, chosen: boolean, pick: () => void, key?: string): HTMLElement {
    const tab = element("button", "tab", ...(key ? [element("b", "", key), " "] : []), name);
    tab.type = "button";
    tab.setAttribute("aria-pressed", String(chosen));
    tab.addEventListener("click", (e) => {
      pick();
      if (e.detail) this.run.focus(); // a mouse click; Enter should run next
    });
    return tab;
  }
}
