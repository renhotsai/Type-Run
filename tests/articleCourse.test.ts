import { describe, expect, it } from "vitest";
import { ArticleCourse } from "../src/articleCourse";
import { typosIn } from "../src/articleScreens";
import { ARTICLES, wordCount } from "../src/articles";
import { CRASH_LOCK_MS, Game, TRAP_LOCK_MS } from "../src/game";
import { isBarrier } from "../src/map";
import type { Target } from "../src/types";

const TEXT = "All good, we go. Yes.";

function start(text = TEXT, seed = 1) {
  const clock = { t: 0 };
  const course = new ArticleCourse(text, seed);
  const game = new Game(course, () => clock.t);
  const step = (t: Target) => {
    const first = game.handleLetter(t.tile.letter);
    return first.kind === "jump-start" ? game.handleLetter(course.jumpKey(t.tile)) : first;
  };
  const expected = () => text[Math.round(course.progress * text.length)]?.toUpperCase();
  const right = () => game.getTargets().find((t) => t.tile.letter === expected())!;
  const written = () => course.written.map((w) => w.char).join("");
  return { clock, course, game, step, expected, right, written };
}

/** An obstacle at a word's end that isn't what the text has there. */
const wrongSymbol = (s: ReturnType<typeof start>) =>
  s.game.getTargets().find((t) => /[ ,.]/.test(t.tile.letter) && t.tile.letter !== s.expected());

/** Play until `find` gives a target, taking the right step meanwhile. */
function playUntil(find: (targets: readonly Target[], s: ReturnType<typeof start>) => Target | undefined) {
  for (let seed = 0; seed < 200; seed++) {
    const s = start(TEXT, seed);
    while (!s.game.finished) {
      const target = find(s.game.getTargets(), s);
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
  it("typing the article without typos writes exactly the article", () => {
    for (const { text } of ARTICLES) {
      const s = start(text);
      while (!s.game.finished) expect(s.step(s.right()).kind).toBe("move");
      expect(s.written()).toBe(text);
      expect(s.game.accuracy).toBe(1);
      expect(s.course.progress).toBe(1);
    }
  });

  it("offers the next character once, except at the edge, and never strands the player", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 400; round++) {
      const s = start(ARTICLES[round % ARTICLES.length].text, round);
      const problems: string[] = [];
      let last = "";
      while (!s.game.finished) {
        const targets = s.game.getTargets();
        const wrongKeys = targets.map((t) => t.tile.letter).filter((k) => k !== s.expected());
        const offered = targets.length - wrongKeys.length;
        const { x } = s.game.player;
        const isEdge = x === 0 || x === 4;
        if (offered !== 1 && !(isEdge && offered === 0)) problems.push("next character not offered once");
        if (new Set(wrongKeys).size !== wrongKeys.length) problems.push("same key twice");
        if (s.right()?.tile.type === "trap") problems.push("right letter in a hole");
        // All three obstacles are always there, also when two of those rows follow each other.
        if (/[A-Z]/.test(last) && wrongKeys.includes(last)) problems.push("last key moves on again");
        const open = targets.filter((t) => t.tile.type !== "trap");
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

  it("shows every letter ahead before the start, and none of them change during the run", () => {
    const s = start(ARTICLES[0].text, 3);
    const seen = new Map<string, string>();
    while (!s.game.finished) {
      for (const tile of s.course.tiles) {
        const look = `${tile.type} ${tile.letter} ${tile.obstacle?.type}`;
        expect(seen.get(tile.id) ?? look).toBe(look);
        seen.set(tile.id, look);
        const isFloor = s.course.tiles.filter((t) => t.y === tile.y).every((t) => t.letter === "");
        if (!isFloor && tile.type !== "blocked") expect(tile.letter).not.toBe("");
      }
      // Far enough to fill the screen, or up to the finish line.
      const last = Math.max(...s.course.tiles.map((t) => t.y));
      expect(last).toBeGreaterThanOrEqual(Math.min(s.game.player.y + 7, s.course.rows - 1));
      const targets = s.game.getTargets().filter((t) => t.tile.type !== "trap");
      s.step(targets[s.game.player.y % targets.length]);
    }
  });

  it("always offers the next character to a player without typos", () => {
    for (let seed = 0; seed < 200; seed++) {
      const s = start(ARTICLES[seed % ARTICLES.length].text, seed);
      while (!s.game.finished) {
        if (!s.right()) throw new Error(`seed ${seed}: right key out of reach at row ${s.game.player.y}`);
        s.step(s.right());
      }
      expect(s.game.accuracy).toBe(1);
    }
  });

  it("puts the right key in every column, and straight ahead as often as chance", () => {
    const straight = { right: 0, all: 0 };
    const perColumn = [0, 0, 0, 0, 0];
    for (let seed = 0; seed < 300; seed++) {
      const s = start(ARTICLES[seed % 4].text, seed);
      while (!s.game.finished) {
        const right = s.right();
        perColumn[right.tile.x]++;
        straight.all++;
        if (right.direction === "forward") straight.right++;
        s.step(right);
      }
    }
    expect(Math.min(...perColumn)).toBeGreaterThan(0);
    expect(straight.right / straight.all).toBeGreaterThan(0.25);
    expect(straight.right / straight.all).toBeLessThan(0.45);
  });

  it("never asks for three taps of one key on a double letter", () => {
    for (let seed = 0; seed < 300; seed++) {
      const { course } = start("Book.", seed);
      expect(course.tiles.filter((t) => t.y === 3 && t.letter === "O" && isBarrier(t))).toEqual([]);
    }
  });

  it("picks wrong letters from the keys around the right one", () => {
    const wrongLetters = (text: string, y: number) => {
      const letters = new Set<string>();
      for (let seed = 0; seed < 100; seed++) {
        for (const t of start(text, seed).course.tiles) if (t.y === y && t.letter && t.letter !== text[y - 1].toUpperCase()) letters.add(t.letter);
      }
      return [...letters].sort().join("");
    };
    expect(wrongLetters("Is.", 2)).toBe("ADWX");
    // O is the only key next to P, so L steps in.
    expect(wrongLetters("Up.", 2)).toBe("LO");
  });

  it("every key goes one row forward: ahead left, straight or ahead right", () => {
    const s = start();
    while (!s.game.finished) {
      const { x, y } = s.game.player;
      for (const { tile } of s.game.getTargets()) {
        expect(tile.y).toBe(y + 1);
        expect(Math.abs(tile.x - x)).toBeLessThanOrEqual(1);
      }
      s.step(s.right());
    }
  });

  it("a wrong letter moves on and stands in for the right one", () => {
    const s = playUntil((ts) => ts.find((t) => t.tile.type === "normal" && t.tile.letter !== "A"));
    expect(s.course.progress).toBe(0);
    s.step(s.target);
    expect(s.course.written).toEqual([{ char: s.written(), kind: "wrong" }]);
    expect(s.game).toMatchObject({ mistakes: 1, openMistakes: 1 });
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

  it("puts the three obstacles side by side at a word's end; a wrong one is passed too and leaves a typo", () => {
    const s = playUntil((_, s) => wrongSymbol(s));
    const targets = s.game.getTargets();
    const row = s.course.tiles.filter((t) => t.y === targets[0].tile.y);
    expect([...new Set(row.map((t) => t.letter))].sort()).toEqual([" ", ",", "."]);
    expect(s.expected()).toBe(" ");
    expect(s.step(s.target)).toMatchObject({ kind: "move", action: s.target.tile.obstacle!.action });
    expect(s.game.player).toMatchObject({ x: s.target.tile.x, y: s.target.tile.y + 1 });
    expect(s.course.written.at(-1)).toEqual({ char: s.target.tile.letter, kind: "wrong" });
    expect(s.game).toMatchObject({ mistakes: 1, openMistakes: 0 }); // only told in the result
    expect(s.expected()).toBe("G"); // on to the next word
  });

  it("passes all three obstacles anywhere, also the last period, and asks for the space after a missed comma", () => {
    const s = start();
    // After a typo the right letter can be out of reach.
    const open = () => s.right() ?? s.game.getTargets().find((t) => t.tile.type !== "trap")!;
    while (!s.game.finished) expect(s.step(wrongSymbol(s) ?? open()).kind).toBe("move");
    expect(s.course.written.filter((w) => w.kind === "wrong" && /[ ,.]/.test(w.char))).toHaveLength(7);
    expect(s.written()).toHaveLength(TEXT.length);
  });

  it("never crashes at a word's end, whatever key is hit", () => {
    const s = start();
    while (!s.game.finished) {
      if (/[ ,.]/.test(s.expected())) {
        expect(s.game.choosesObstacle).toBe(true);
        expect(s.game.handleLetter("Q").kind).toBe("miss");
        expect(s.game.lockRemainingMs).toBe(0);
      } else expect(s.game.choosesObstacle).toBe(false);
      s.step(s.right());
    }
    expect(s.game.stats.crashes).toBe(0);
  });

  it("asks for the space after a comma or period, and gives each symbol its own move", () => {
    const actions: Record<string, unknown> = {};
    const s = start();
    while (!s.game.finished) {
      const key = s.expected();
      const result = s.step(s.right());
      if (!/[A-Z]/.test(key) && result.kind === "move") actions[key] = result.action;
      if (key === ",") expect(s.expected()).toBe(" ");
      if (key === "." && !s.game.finished) expect(s.expected()).toBe(" ");
    }
    expect(actions).toEqual({ " ": "jump", ",": "slide", ".": "climb" });
  });

  it("a key that isn't next to the player is a miss and is not written", () => {
    const s = start();
    expect(s.game.handleLetter(" ").kind).toBe("miss");
    expect(s.written()).toBe("");
    expect(s.game.stats.misses).toBe(1);
  });

  it("a jump takes the letter on the barrier and the one behind it, and a failed jump writes nothing", () => {
    const s = playUntil((ts) => ts.find((t) => isBarrier(t.tile) && t.tile.y === 1)); // in the first word
    const at = Math.round(s.course.progress * TEXT.length);
    const before = s.course.written.length;
    s.game.handleLetter(s.target.tile.letter);
    s.clock.t += s.course.jumpWindowMs + 1;
    expect(s.game.update()?.kind).toBe("crash");
    expect(s.course.written).toHaveLength(before);
    const next = TEXT[at + 1].toUpperCase();
    expect(s.course.jumpKey(s.target.tile)).toBe(next);
    s.clock.t += CRASH_LOCK_MS;
    s.game.handleLetter(s.target.tile.letter);
    expect(s.game.handleLetter("Z")).toMatchObject({ kind: "crash", reason: "wrong-key" });
    expect(s.course.written).toHaveLength(before);
    s.clock.t += CRASH_LOCK_MS;
    s.game.handleLetter(s.target.tile.letter);
    expect(s.game.handleLetter(next).kind).toBe("move");
    expect(s.course.written.slice(before)).toMatchObject([{}, { char: TEXT[at + 1], kind: "correct" }]);
    expect(s.game.player.y).toBe(s.target.tile.y + 1);
  });

  it("puts no ×2 barrier on a word's last letter, where no letter follows", () => {
    for (let seed = 0; seed < 300; seed++) {
      const { course } = start("At a.", seed);
      const rowsBeforeSymbol = course.tiles.filter((t) => t.obstacle && !isBarrier(t)).map((t) => t.y - 1);
      expect(course.tiles.filter((t) => isBarrier(t) && rowsBeforeSymbol.includes(t.y))).toEqual([]);
    }
  });

  it("counts accuracy over the characters written", () => {
    const s = playUntil((_, s) => wrongSymbol(s));
    s.step(s.target);
    while (!s.game.finished) s.step(s.right());
    expect(s.game.accuracy).toBeCloseTo((TEXT.length - 1) / TEXT.length);
  });

  it("lists what was typed for what, the same typos together", () => {
    const written = [..."Tne,cat"].map((char) => ({ char, kind: "correct" as "correct" | "wrong" | "extra" }));
    written[1].kind = written[3].kind = "wrong";
    written.splice(2, 0, { char: "w", kind: "extra" });
    expect(typosIn("The cat", written)).toEqual([
      { typed: "n", right: "h", count: 1 },
      { typed: ",", right: " ", count: 1 },
    ]);
    const s = playUntil((_, s) => wrongSymbol(s));
    s.step(s.target);
    while (!s.game.finished) s.step(s.right() ?? s.game.getTargets().find((t) => t.tile.type !== "trap")!);
    expect(typosIn(TEXT, s.course.written).reduce((sum, t) => sum + t.count, 0)).toBe(s.course.typos);
  });
});
