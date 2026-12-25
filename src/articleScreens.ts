import type { Written } from "./articleCourse";
import { element } from "./dom";
import { penalty } from "./format";

/** The player's own version, typos in red. */
export function renderWritten(root: HTMLElement, written: readonly Written[]): void {
  root.replaceChildren(
    ...written.map(({ char, kind }) => {
      if (kind === "correct") return char;
      return element("span", char === " " ? "typo space" : "typo", char);
    }),
  );
}

export interface Typo {
  typed: string;
  right: string;
  count: number;
}

/** What was typed for what, the same ones together, in the order they first came up. */
export function typosIn(text: string, written: readonly Written[]): Typo[] {
  const typos = new Map<string, Typo>();
  let at = 0;
  for (const { char, kind } of written) {
    if (kind === "extra") continue; // a fall, which leaves its place to the right letter
    const right = text[at++];
    if (kind !== "wrong") continue;
    const typo = typos.get(char + right) ?? { typed: char, right, count: 0 };
    typo.count++;
    typos.set(char + right, typo);
  }
  return [...typos.values()];
}

const NAMES: Record<string, string> = { " ": "Space", ",": "comma", ".": "period" };
const nameOf = (char: string) => NAMES[char] ?? char;

/** Everything that added time, with its seconds. Empty without mistakes. */
export function renderPenalties(root: HTMLElement, typos: readonly Typo[], wrongKeys: number): void {
  const item = (count: number, ...what: (Node | string)[]) => element("li", "", ...what, " ", element("b", "penalty", `+${penalty(count)} s`));
  root.replaceChildren(
    ...typos.map(({ typed, right, count }) =>
      item(count, element("b", "", nameOf(typed)), " instead of ", element("b", "", nameOf(right)), count > 1 ? ` ×${count}` : ""),
    ),
    ...(wrongKeys ? [item(wrongKeys, `${wrongKeys} wrong ${wrongKeys === 1 ? "key" : "keys"}`)] : []),
  );
}
