import { ARTICLES, wordCount, type Article, type ArticleLevel } from "./articles";

/** What lies on a lane behind its letter, far to near. */
type Scenery = "floor" | "hole" | "ditch" | "rail" | "wall";

interface Choice {
  key: string;
  name: string;
  note: string;
  scenery: readonly Scenery[];
  pick: () => void;
}

const LEVELS: Record<ArticleLevel, { key: string; name: string; note: string; scenery: readonly Scenery[] }> = {
  normal: { key: "N", name: "Normal", note: "Type ~15 words", scenery: ["floor", "ditch"] },
  hard: { key: "H", name: "Hard", note: "Type ~40 words", scenery: ["ditch", "rail"] },
  expert: { key: "X", name: "Expert", note: "Type ~80 words. Yikes.", scenery: ["rail", "wall"] },
};

export type EasyMode = "race" | "score";

/** Time for the runner to reach the picked letter before the screen changes. */
const RUN_UP_MS = 320;

/**
 * The menu is played like the game: every choice is a lane with a letter, and
 * typing the letter (or clicking it) sends the runner there. First the
 * difficulties, then the modes of Easy or the articles of the others.
 */
export class StartScreen {
  private choices: Choice[] = [];
  private floor!: HTMLElement;
  private runner!: HTMLElement;
  private leaving = false;
  /** Typed while the runner was still on the way, meant for the next set of lanes. */
  private typedAhead: string | null = null;

  constructor(
    private root: HTMLElement,
    private onEasy: (mode: EasyMode) => void,
    private onArticle: (article: Article) => void,
  ) {}

  showLevels(): void {
    const levels = (Object.keys(LEVELS) as ArticleLevel[]).map((level) => ({
      ...LEVELS[level],
      pick: () => this.showArticles(level),
    }));
    this.show("Hit a letter. Pick a lane. Run!", [
      { key: "E", name: "Easy", note: "Type what you see", scenery: ["floor", "hole"], pick: () => this.showEasyModes() },
      ...levels,
    ]);
  }

  private showEasyModes(): void {
    this.show("Easy: race the clock or chase the points?", [
      { key: "R", name: "Race", note: "Reach the finish, fast", scenery: ["floor", "ditch"], pick: () => this.onEasy("race") },
      { key: "S", name: "Score", note: "60 seconds. Grab points!", scenery: ["hole", "wall"], pick: () => this.onEasy("score") },
    ]);
    this.addBack();
  }

  showArticles(level: ArticleLevel): void {
    const { name, scenery } = LEVELS[level];
    this.show(
      `${name}: hit a letter, pick your text`,
      ARTICLES.filter((a) => a.level === level).map((article) => ({
        key: article.key,
        name: article.title,
        note: `${wordCount(article.text)} words`,
        scenery,
        pick: () => this.onArticle(article),
      })),
    );
    this.addBack();
  }

  private addBack(): void {
    const back = element("button", "secondary menu-back", "Change level (Esc)");
    back.type = "button";
    back.addEventListener("click", () => this.showLevels());
    this.root.append(back);
  }

  /** A typed letter; letters without a lane do nothing. */
  type(letter: string): void {
    if (this.leaving) {
      this.typedAhead = letter;
      return;
    }
    const i = this.choices.findIndex((c) => c.key === letter);
    if (i >= 0) this.pick(i);
  }

  private show(hint: string, choices: Choice[]): void {
    this.leaving = false;
    this.typedAhead = null;
    this.choices = choices;
    this.runner = element("div", "menu-runner");
    this.floor = element("div", "menu-floor", ...choices.map((c, i) => this.lane(c, i)), this.runner);
    const scene = element("div", "menu-scene", this.floor);
    this.root.replaceChildren(element("div", "menu-stage", title(), scene, element("p", "menu-hint", hint)));
  }

  private lane({ key, name, note, scenery }: Choice, i: number): HTMLElement {
    const nameEl = element("span", "menu-name", name);
    const label = element("span", "menu-label", nameEl, element("span", "menu-note", note));
    const button = element("button", "menu-choice", element("span", "menu-key", key), label);
    button.type = "button";
    button.addEventListener("click", () => this.pick(i));
    const rows = scenery.map((kind) => element("div", `menu-row ${kind}`));
    return element("div", "menu-lane", ...rows, button, element("div", "menu-start"));
  }

  private pick(i: number): void {
    if (this.leaving) return;
    this.leaving = true;
    const { floor, runner } = this;
    const lane = floor.children[i] as HTMLElement;
    const button = lane.querySelector<HTMLElement>(".menu-choice")!;
    const key = button.querySelector<HTMLElement>(".menu-key")!;
    button.classList.add("picked");
    // Layout sizes, which the 3D view doesn't change.
    const x = lane.offsetLeft + lane.offsetWidth / 2 - floor.offsetWidth / 2;
    const y = button.offsetTop + key.offsetHeight / 2 - (runner.offsetTop + runner.offsetHeight / 2);
    runner.style.transform = `translate(${x}px, ${y}px)`;
    window.setTimeout(() => {
      // Esc can have rebuilt the screen in the meantime.
      if (this.floor !== floor || this.root.hidden) return;
      const next = this.typedAhead;
      this.choices[i].pick();
      if (next && !this.root.hidden) this.type(next);
    }, RUN_UP_MS);
  }
}

function title(): HTMLElement {
  const words = ["TYPE", "RUN"].map((word) => element("span", "", ...[...word].map((letter) => element("b", "", letter))));
  const heading = element("h1", "menu-title", ...words);
  heading.setAttribute("aria-label", "TYPE RUN");
  return heading;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]) {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}
