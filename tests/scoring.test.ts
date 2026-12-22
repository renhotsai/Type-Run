import { describe, expect, it } from "vitest";
import { ArticleCourse } from "../src/articleCourse";
import { Game, TRAP_LOCK_MS } from "../src/game";
import { SCORE_HARDEST_ROW, SCORE_MAP_LENGTH, generateScoreMap } from "../src/generator";
import { mapCourse, parseMap, validateMap } from "../src/map";
import { SCORE_RUN_MS, comboMultiplier } from "../src/scoring";

/** One lane straight up: A, B, C … with Y on the left and Z on the right. */
function lane(rows: number, timeLimitMs: number | null = null) {
  const clock = { t: 0 };
  const letters = Array.from({ length: rows }, (_, y) => String.fromCharCode(65 + (y % 20)));
  const map = parseMap(letters.map((l) => `. Y ${l} Z .`).reverse(), { x: 2, y: 0 });
  const game = new Game(mapCourse(map), () => clock.t, timeLimitMs);
  const forward = (n: number) => {
    for (let i = 0; i < n; i++) game.handleLetter(letters[game.player.y + 1]);
  };
  return { game, clock, forward };
}

describe("points", () => {
  it("raises the multiplier at 5, 10, 20 and 30 steps", () => {
    expect([1, 4, 5, 9, 10, 19, 20, 29, 30, 99].map(comboMultiplier)).toEqual([1, 1, 1.2, 1.2, 1.5, 1.5, 1.8, 1.8, 2, 2]);
  });

  it("gives 10 points a row times the multiplier", () => {
    const { game, forward } = lane(20);
    forward(4);
    expect(game.player.score).toBe(40);
    forward(1);
    expect(game.player.score).toBe(52);
  });

  it("gives nothing for steps to the side, and they keep the combo", () => {
    const { game, forward } = lane(20);
    forward(3);
    game.handleLetter("Y");
    game.handleLetter("D");
    expect(game.player).toMatchObject({ score: 30, combo: 3 });
  });

  it("takes 10 points and the combo for a mistake, never going below 0", () => {
    const { game, forward } = lane(20);
    forward(3);
    game.handleLetter("X");
    expect(game.player).toMatchObject({ score: 20, combo: 0, bestCombo: 3 });
    for (let i = 0; i < 5; i++) game.handleLetter("X");
    expect(game.player.score).toBe(0);
  });

  it("pays both rows of a jump, and a hole costs only the combo", () => {
    const clock = { t: 0 };
    const game = new Game(mapCourse(parseMap(["ABCDE", "KLPNO", "PQM2RS", "FGoHIJ"], { x: 2, y: 0 })), () => clock.t);
    game.handleLetter("M");
    game.handleLetter("M");
    expect(game.player).toMatchObject({ score: 20, combo: 1 });
    game.reset();
    game.handleLetter("G");
    expect(game.player).toMatchObject({ score: 0, combo: 0 });
    expect(game.mistakes).toBe(0);
    clock.t = TRAP_LOCK_MS;
    expect(game.raceMs).toBe(TRAP_LOCK_MS);
  });
});

describe("race time", () => {
  it("adds a second per missed key and failed jump", () => {
    const { game, clock, forward } = lane(4);
    forward(1);
    game.handleLetter("X");
    game.handleLetter("X");
    clock.t = 5000;
    forward(2);
    expect(game.finished).toBe(true);
    clock.t = 9000;
    expect(game.elapsedMs).toBe(5000);
    expect(game.raceMs).toBe(7000);
    expect(game.accuracy).toBe(3 / 5);
    expect(game.cpm).toBe(36);
  });

  it("adds a second per typo in an article", () => {
    const course = new ArticleCourse("It rained.", 1);
    const game = new Game(course, () => 0);
    const wrong = game.getTargets().find((t) => t.tile.letter !== "I" && t.tile.type === "normal");
    game.handleLetter(wrong!.tile.letter);
    expect(course.typos).toBe(1);
    expect(game.mistakes).toBe(1);
    game.reset();
    expect(game.mistakes).toBe(0);
  });
});

describe("a timed run", () => {
  it("starts at the first key, ends on time and ignores later keys", () => {
    const { game, clock, forward } = lane(20, SCORE_RUN_MS);
    clock.t = 5000;
    expect(game.update()).toBeNull();
    forward(1);
    clock.t += SCORE_RUN_MS - 1;
    expect(game.update()).toBeNull();
    forward(1);
    clock.t += 500;
    expect(game.update()).toEqual({ kind: "time-up" });
    expect(game.update()).toBeNull();
    forward(1);
    expect(game.player.score).toBe(20);
    expect(game.elapsedMs).toBe(SCORE_RUN_MS);
    expect(game.getTargets()).toEqual([]);
  });

  it("counts no key that comes too late, even before the next frame", () => {
    const { game, clock, forward } = lane(20, SCORE_RUN_MS);
    forward(1);
    clock.t = SCORE_RUN_MS;
    // Reported, or the result would never show.
    expect(game.handleLetter("C")).toEqual({ kind: "time-up" });
    expect(game.handleLetter("C")).toEqual({ kind: "ignored" });
    expect(game.finished).toBe(true);
    expect(game.player.score).toBe(10);
    expect(game.log).toEqual([{ key: "B", at: 0 }]);
  });
});

describe("generateScoreMap", () => {
  const maps = Array.from({ length: 10 }, (_, seed) => generateScoreMap(seed));

  it("gives valid maps, longer than anyone can run in 60 seconds", () => {
    for (const map of maps) {
      expect(validateMap(map).errors).toEqual([]);
      expect(map.length).toBeGreaterThan(SCORE_MAP_LENGTH);
    }
  });

  it("gets denser up to the hardest row", () => {
    const share = (from: number, to: number) => {
      const tiles = maps.flatMap((map) => map.tiles.filter((t) => t.y >= from && t.y < to));
      return tiles.filter((t) => ["blocked", "trap"].includes(t.type) || t.obstacle?.type === "high_barrier").length / tiles.length;
    };
    expect(share(30, 60)).toBeGreaterThan(share(1, 10));
    expect(share(SCORE_HARDEST_ROW + 40, SCORE_HARDEST_ROW + 140)).toBeGreaterThan(share(30, 60));
  });
});
