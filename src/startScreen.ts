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
  normal: { key: "N", name: "普通", note: "背約 15 個字", scenery: ["floor", "ditch"] },
  hard: { key: "H", name: "困難", note: "背約 40 個字", scenery: ["ditch", "rail"] },
  expert: { key: "X", name: "專家", note: "背約 80 個字", scenery: ["rail", "wall"] },
};

/** Time for the runner to reach the picked letter before the screen changes. */
const RUN_UP_MS = 320;

/**
 * The menu is played like the game: every choice is a lane with a letter, and
 * typing the letter (or clicking it) sends the runner there. First the
 * difficulties, then the articles of the chosen one.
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
    private onEasy: () => void,
    private onArticle: (article: Article) => void,
  ) {}

  showLevels(): void {
    const levels = (Object.keys(LEVELS) as ArticleLevel[]).map((level) => ({
      ...LEVELS[level],
      pick: () => this.showArticles(level),
    }));
    this.show("打字母，選一條路開跑", [
      { key: "E", name: "簡易", note: "看到什麼打什麼", scenery: ["floor", "hole"], pick: this.onEasy },
      ...levels,
    ]);
  }

  showArticles(level: ArticleLevel): void {
    const { name, scenery } = LEVELS[level];
    this.show(
      `${name}：打字母，選一篇文章`,
      ARTICLES.filter((a) => a.level === level).map((article) => ({
        key: article.key,
        name: article.title,
        note: `${wordCount(article.text)} 個字`,
        scenery,
        pick: () => this.onArticle(article),
      })),
    );
    const back = element("button", "secondary menu-back", "換難度（Esc）");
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
    const nameEl = element("span", /[a-z]/.test(name) ? "menu-name long" : "menu-name", name);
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
