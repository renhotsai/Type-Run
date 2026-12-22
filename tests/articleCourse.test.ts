import { describe, expect, it } from "vitest";
import { ArticleCourse } from "../src/articleCourse";
import { ARTICLES, wordCount } from "../src/articles";
import { Game, JUMP_WINDOW_MS, TRAP_LOCK_MS } from "../src/game";
import { isBarrier } from "../src/map";
import type { Target } from "../src/types";

const TEXT = "All good, we go. Yes.";

function start(text = TEXT, seed = 1) {
  const clock = { t: 0 };
  const course = new ArticleCourse(text, seed);
  const game = new Game(course, () => clock.t);
  const step = (t: Target) => {
    const first = game.handleLetter(t.tile.letter);
    return first.kind === "jump-start" ? game.handleLetter(t.tile.letter) : first;
  };
  const expected = () => text[Math.round(course.progress * text.length)]?.toUpperCase();
  const right = () => game.getTargets().find((t) => t.tile.letter === expected())!;
  const written = () => course.written.map((w) => w.char).join("");
  return { clock, course, game, step, expected, right, written };
}

/** Play until `find` gives a target, taking the right step meanwhile. */
function playUntil(find: (targets: readonly Target[]) => Target | undefined) {
  for (let seed = 0; seed < 200; seed++) {
    const s = start(TEXT, seed);
    while (!s.game.finished) {
      const target = find(s.game.getTargets());
      if (target) return { ...s, target };
      s.step(s.right());
    }
  }
  throw new Error("not found");
}

describe("articles", () => {
  it("only use letters, single spaces, commas and periods the game can ask for", () => {
    for (const { id, text } of ARTICLES) expect(text, id).toMatch(/^([A-Za-z]+[,.]? )*[A-Za-z]+\.$/);
  });
  it("can each be picked with their own letter on the start screen", () => {
    const picks = ARTICLES.map((a) => `${a.level} ${a.key}`);
    expect(new Set(picks).size).toBe(ARTICLES.length);
    for (const { key, title } of ARTICLES) {
      expect(key).toMatch(/^[A-Z]$/);
      expect(title.toUpperCase()).toContain(key);
    }
  });
  it("have unique ids and stay near their level's length", () => {
    expect(new Set(ARTICLES.map((a) => a.id)).size).toBe(ARTICLES.length);
    const limits = { normal: [10, 20], hard: [30, 50], expert: [65, 95] };
    for (const { id, level, text } of ARTICLES) {
      expect(wordCount(text), id).toBeGreaterThanOrEqual(limits[level][0]);
      expect(wordCount(text), id).toBeLessThanOrEqual(limits[level][1]);
    }
  });
});

describe("ArticleCourse", () => {
  it("typing the article from memory writes exactly the article", () => {
    for (const { text } of ARTICLES) {
      const s = start(text);
      while (!s.game.finished) expect(s.step(s.right()).kind).toBe("move");
      expect(s.written()).toBe(text);
      expect(s.course.accuracy).toBe(1);
      expect(s.course.progress).toBe(1);
    }
  });

  it("always offers the next character exactly once, whatever way the player takes", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 400; round++) {
      const s = start(ARTICLES[round % ARTICLES.length].text, round);
      const problems: string[] = [];
      let last = "";
      while (!s.game.finished) {
        const targets = s.game.getTargets();
        const wrongKeys = targets.map((t) => t.tile.letter).filter((k) => k !== s.expected());
        if (targets.length - wrongKeys.length !== 1) problems.push("next character not offered once");
        if (new Set(wrongKeys).size !== wrongKeys.length) problems.push("same key twice");
        if (s.right()?.tile.type === "trap") problems.push("right letter in a hole");
        if (wrongKeys.includes(last)) problems.push("last key moves on again");
        const open = targets.filter((t) => t.tile.type !== "trap" && !t.solid);
        const target = open[random(open.length)];
        last = target.tile.letter;
        const from = { ...s.game.player };
        if (s.step(target).kind !== "move" || (from.x === s.game.player.x && from.y === s.game.player.y)) {
          problems.push("did not move");
          break;
        }
      }
      expect(problems, `round ${round}`).toEqual([]);
      expect(s.written()).toHaveLength(s.course.text.length);
    }
  });

  it("is the same run for the same seed and the same steps", () => {
    const [a, b] = [start(TEXT, 5), start(TEXT, 5)];
    while (!a.game.finished) {
      expect(a.course.tiles).toEqual(b.course.tiles);
      a.step(a.right());
      b.step(b.right());
    }
  });

  it("closes used floor, so nobody can step back", () => {
    const s = playUntil((ts) => ts.find((t) => t.direction !== "forward" && t.tile.type === "normal"));
    const { x, y } = s.game.player;
    s.step(s.target);
    expect(s.course.tiles.find((t) => t.x === x && t.y === y)!.type).toBe("closed");
    expect(s.game.getTargets().some((t) => t.tile.x === x && t.tile.y === y)).toBe(false);
  });

  it("a wrong letter moves on and stands in for the right one", () => {
    const s = playUntil((ts) => ts.find((t) => t.tile.type === "normal" && t.tile.letter !== "A"));
    expect(s.course.progress).toBe(0);
    s.step(s.target);
    expect(s.course.written).toEqual([{ char: s.written(), kind: "wrong" }]);
    expect(s.written()).toMatch(/^[A-Z]$/); // capital, like the A it replaces
    expect(s.expected()).toBe("L");
  });

  it("a fall adds a typo, puts the player back and locks the keyboard", () => {
    const s = playUntil((ts) => ts.find((t) => t.tile.type === "trap"));
    const before = s.course.written.length;
    const next = s.expected();
    expect(s.step(s.target).kind).toBe("fall");
    expect(s.game.lockRemainingMs).toBe(TRAP_LOCK_MS);
    expect(s.course.written.slice(before)).toMatchObject([{ kind: "extra" }]);
    expect(s.expected()).toBe(next);
    expect(s.right()).toBeDefined();
  });

  it("puts the three obstacles side by side at a word's end; a wrong one throws the player back", () => {
    const s = playUntil((ts) => ts.find((t) => t.solid));
    const targets = s.game.getTargets();
    expect(targets.map((t) => t.tile.letter).sort()).toEqual([" ", ",", "."]);
    expect(new Set(targets.map((t) => t.tile.y)).size).toBe(1);
    const pos = { ...s.game.player };
    expect(s.step(s.target).kind).toBe("bump");
    expect(s.game.player).toMatchObject({ x: pos.x, y: pos.y });
    expect(s.game.lockRemainingMs).toBe(0);
    expect(s.course.written.at(-1)).toEqual({ char: s.target.tile.letter, kind: "extra" });
    expect(s.game.stats.bumps).toBe(1);
    expect(s.step(s.right())).toMatchObject({ kind: "move", action: "jump" });
  });

  it("fills in the space after a comma, and gives each symbol its own move", () => {
    const actions: Record<string, unknown> = {};
    const s = start();
    while (!s.game.finished) {
      const key = s.expected();
      const result = s.step(s.right());
      if (!/[A-Z]/.test(key) && result.kind === "move") actions[key] = result.action;
      if (key === ",") expect(s.course.written.slice(-2)).toEqual([{ char: ",", kind: "correct" }, { char: " ", kind: "auto" }]);
    }
    expect(actions).toEqual({ " ": "jump", ",": "slide", ".": "climb" });
  });

  it("a key that isn't next to the player is a miss and is not written", () => {
    const s = start();
    expect(s.game.handleLetter(" ").kind).toBe("miss");
    expect(s.written()).toBe("");
    expect(s.game.stats.misses).toBe(1);
  });

  it("a ×2 jump also writes the letter it lands on, and a failed jump writes nothing", () => {
    const s = playUntil((ts) => ts.find((t) => isBarrier(t.tile) && t.tile.y === 1)); // in the first word
    const at = Math.round(s.course.progress * TEXT.length);
    const before = s.course.written.length;
    s.game.handleLetter(s.target.tile.letter);
    s.clock.t += JUMP_WINDOW_MS + 1;
    expect(s.game.update()?.kind).toBe("jump-fail");
    expect(s.course.written).toHaveLength(before);
    s.step(s.target);
    expect(s.course.written.slice(before)).toMatchObject([{}, { char: TEXT[at + 1], kind: "auto" }]);
    expect(s.target.landing).toMatchObject({ filled: true, letter: TEXT[at + 1].toUpperCase() });
    expect(s.game.player.y).toBe(s.target.tile.y + 1);
  });

  it("a ×2 jump on a word's last letter leaves the symbol to the player", () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = start("A.", seed);
      const barrier = s.game.getTargets().find((t) => isBarrier(t.tile));
      if (!barrier) continue;
      s.step(barrier);
      expect(s.course.written).toHaveLength(1);
      expect(s.expected()).toBe(".");
      return;
    }
    throw new Error("no barrier found");
  });

  it("counts accuracy over what was written, without what was filled in", () => {
    const s = playUntil((ts) => ts.find((t) => t.solid));
    s.step(s.target);
    while (!s.game.finished) s.step(s.right());
    const typed = s.course.written.filter((w) => w.kind !== "auto").length;
    expect(typed).toBeLessThan(TEXT.length);
    expect(s.course.accuracy).toBeCloseTo((typed - 1) / typed);
  });
});
