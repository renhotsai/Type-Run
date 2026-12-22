import type { Written } from "./articleCourse";
import { ARTICLES, wordCount, type Article, type ArticleLevel } from "./articles";

const LEVELS: ReadonlyArray<{ level: ArticleLevel; name: string }> = [
  { level: "normal", name: "普通" },
  { level: "hard", name: "困難" },
  { level: "expert", name: "專家" },
];

/** Fill the menu: free running first, then the articles by difficulty. */
export function renderMenu(root: HTMLElement, onEasy: () => void, onArticle: (article: Article) => void): void {
  root.replaceChildren(
    levelBlock("簡易", "沒有文章，看到什麼字母就打什麼", [choice("隨機地圖", onEasy)]),
    ...LEVELS.map(({ level, name }) => {
      const articles = ARTICLES.filter((a) => a.level === level);
      const counts = articles.map((a) => wordCount(a.text));
      return levelBlock(
        name,
        `憑記憶打出一篇文章，${Math.min(...counts)}–${Math.max(...counts)} 個字`,
        articles.map((a) => choice(a.title, () => onArticle(a))),
      );
    }),
  );
}

function levelBlock(name: string, note: string, choices: HTMLElement[]): HTMLElement {
  const block = document.createElement("div");
  block.className = "level";
  const heading = document.createElement("h2");
  const small = document.createElement("small");
  small.textContent = note;
  heading.append(name, small);
  const list = document.createElement("div");
  list.className = "level-choices";
  list.append(...choices);
  block.append(heading, list);
  return block;
}

function choice(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

/** The player's own version, typos in red. */
export function renderWritten(root: HTMLElement, written: readonly Written[]): void {
  root.replaceChildren(
    ...written.map(({ char, kind }) => {
      if (kind === "correct" || kind === "auto") return char;
      const typo = document.createElement("span");
      typo.className = char === " " ? "typo space" : "typo";
      typo.textContent = char;
      return typo;
    }),
  );
}
