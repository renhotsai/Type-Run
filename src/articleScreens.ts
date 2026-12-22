import type { Written } from "./articleCourse";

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
