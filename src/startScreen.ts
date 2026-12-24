import { ARTICLES, wordCount, type Article, type ArticleLevel } from "./articles";
import { element } from "./dom";
import { MenuScene, type Lane, type Sign } from "./menuScene";
import type { Stage } from "./stage";

interface Choice extends Sign {
  pick: () => void;
}

const LEVELS: Record<ArticleLevel, Lane> = {
  normal: { key: "N", name: "Normal", note: "Type ~15 words", scenery: "pipe" },
  hard: { key: "H", name: "Hard", note: "Type ~40 words", scenery: "hurdle" },
  expert: { key: "X", name: "Expert", note: "Type ~80 words. Yikes.", scenery: "platform" },
};

export type EasyMode = "race" | "score";

/** Time for the runner to reach the picked letter before the screen changes. */
const RUN_UP_MS = 420;

/**
 * The menu is played like the game: every choice is a lane on the roof with a letter, and
 * typing the letter (or clicking it) sends the runner there. First the
 * difficulties, then the modes of Easy or the articles of the others.
 */
export class StartScreen {
  private choices: Choice[] = [];
  private buttons: HTMLElement[] = [];
  private scene: MenuScene | null = null;
  private lit = -1;
  private leaving = false;
  /** Typed while the runner was still on the way, meant for the next set of lanes. */
  private typedAhead: string | null = null;

  constructor(
    private root: HTMLElement,
    /** Null when the browser can't draw 3D: then the choices are plain buttons. */
    private stage: () => Stage | null,
    private onEasy: (mode: EasyMode) => void,
    private onArticle: (article: Article) => void,
    private onBoards: () => void,
    private onTutorial: () => void,
    private onBack: () => void,
  ) {}

  /** `suggestEasy` marks Easy as the place to start. */
  showLevels(suggestEasy = false): void {
    const levels = (Object.keys(LEVELS) as ArticleLevel[]).map((level) => ({
      ...LEVELS[level],
      pick: () => this.showArticles(level),
    }));
    this.show("Hit a letter. Pick a lane. Run!", [
      { key: "E", name: "Easy", note: suggestEasy ? "New? Start here!" : "Type what you see", highlight: suggestEasy, scenery: "hole", pick: () => this.showEasyModes() },
      ...levels,
    ], 0, [
      { key: "L", name: "Leaderboard", note: "The top 10", pick: this.onBoards },
      { key: "T", name: "Tutorial", note: "How to play", pick: this.onTutorial },
    ]);
  }

  private showEasyModes(): void {
    this.show("Easy: race the clock or chase the points?", [
      { key: "R", name: "Race", note: "Reach the finish, fast", scenery: "hurdle", pick: () => this.onEasy("race") },
      { key: "S", name: "Score", note: "60 seconds. Grab points!", scenery: "platform", pick: () => this.onEasy("score") },
    ]);
    this.addBack();
  }

  showArticles(level: ArticleLevel): void {
    const { name, scenery } = LEVELS[level];
    const look = 1 + Object.keys(LEVELS).indexOf(level);
    this.show(
      `${name}: hit a letter, pick your text`,
      ARTICLES.filter((a) => a.level === level).map((article) => ({
        key: article.key,
        name: article.title,
        note: `${wordCount(article.text)} words`,
        scenery,
        pick: () => this.onArticle(article),
      })),
      look,
    );
    this.addBack();
  }

  private addBack(): void {
    const back = element("button", "secondary menu-back", "Change level (Esc)");
    back.type = "button";
    back.addEventListener("click", this.onBack);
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

  /**
   * `look` picks the color of the roof, so every menu is another house. `sides` are
   * choices that are not a level, on smaller signs next to the runner.
   */
  private show(hint: string, lanes: Array<Choice & Lane>, look = 0, sides: Choice[] = []): void {
    this.leaving = false;
    this.typedAhead = null;
    const choices: Choice[] = [...lanes, ...sides];
    this.choices = choices;
    this.lit = -1;
    const stage = this.stage();
    this.scene = stage && new MenuScene(stage, lanes, look, sides);
    this.buttons = choices.map((choice, i) => this.button(choice, i));
    const list = element("div", stage ? "menu-lanes" : "menu-lanes plain", ...this.buttons);
    this.root.replaceChildren(element("div", "menu-head", title(), element("p", "menu-hint", hint)), list);
  }

  /** In 3D it is see-through and lies over its lane, which lights up on focus. */
  private button({ key, name, note }: Choice, i: number): HTMLElement {
    const button = element("button", "menu-choice", element("b", "", key), " ", element("span", "menu-name", name), " ", element("span", "", note));
    button.type = "button";
    button.addEventListener("click", () => this.pick(i));
    for (const type of ["pointerenter", "focus"]) button.addEventListener(type, () => this.light(i));
    for (const type of ["pointerleave", "blur"]) button.addEventListener(type, () => this.light(this.buttons.findIndex((b) => b.matches(":focus-visible")))); // or -1
    return button;
  }

  private light(i: number): void {
    if (this.lit !== i) this.scene?.point((this.lit = i));
  }

  /** Called every frame while the menu, or what was picked from it, is in view. */
  frame(now: number): void {
    const { scene } = this;
    if (!scene) return;
    scene.frame(now);
    if (this.root.hidden) return;
    this.buttons.forEach((button, i) => {
      const corners = scene.outline(i);
      const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      const px = (n: number) => `${Math.round(n)}px`;
      // Cut to the lane, or it would lie over the ones next to it.
      const shape = corners.map(({ x, y }) => `${px(x - left)} ${px(y - top)}`).join();
      const place = `left:${px(left)};top:${px(top)};width:${px(Math.max(...xs) - left)};height:${px(Math.max(...ys) - top)};clip-path:polygon(${shape})`;
      if (button.dataset.place === place) return;
      button.dataset.place = place; // writing the style every frame would lay out the page again
      button.style.cssText = place;
    });
  }

  private pick(i: number): void {
    if (this.leaving) return;
    this.leaving = true;
    const { buttons } = this;
    this.scene?.pick(i);
    window.setTimeout(() => {
      // Esc can have rebuilt the screen in the meantime.
      if (this.buttons !== buttons || this.root.hidden) return;
      const next = this.typedAhead;
      this.choices[i].pick();
      if (next && !this.root.hidden) this.type(next);
    }, this.scene ? RUN_UP_MS : 0);
  }
}

function title(): HTMLElement {
  const words = ["TYPE", "RUN"].map((word) => element("span", "", ...[...word].map((letter) => element("b", "", letter))));
  const heading = element("h1", "menu-title", ...words);
  heading.setAttribute("aria-label", "TYPE RUN");
  return heading;
}
