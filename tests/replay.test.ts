import { describe, expect, it } from "vitest";
import { ArticleCourse } from "../src/articleCourse";
import { ARTICLES } from "../src/articles";
import { Game, type KeyPress } from "../src/game";
import { generateScoreMap } from "../src/generator";
import { mapCourse } from "../src/map";
import { SCORE_BOARD, costOf, isBoard, replay, rulesVersion } from "../src/replay";
import { SCORE_RUN_MS } from "../src/scoring";
import { playThrough } from "./runner";

const newGame = (board: string, seed: number, now = () => 0) =>
  board === SCORE_BOARD
    ? new Game(mapCourse(generateScoreMap(seed)), now, SCORE_RUN_MS)
    : new Game(new ArticleCourse(ARTICLES.find((a) => a.id === board)!.text, seed), now);

function run(board: string, seed: number, msPerKey = 200): Game {
  const game = newGame(board, seed);
  playThrough(game, msPerKey);
  return game;
}

describe("replay", () => {
  it("gives every kind of run the result it had", () => {
    for (const board of [SCORE_BOARD, ...ARTICLES.map((a) => a.id)]) {
      const game = run(board, 7);
      expect(costOf(board, replay(board, 7, game.log)!), board).toBe(costOf(board, game));
    }
  });

  it("agrees with a game that was updated every frame, whatever keys were hit", () => {
    const keys = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ ,."];
    let falls = 0;
    let jumpFails = 0;
    for (let seed = 0; seed < 20; seed++) {
      const clock = { t: 1234 };
      const game = newGame(SCORE_BOARD, seed, () => clock.t);
      for (let i = 0; !game.finished; i++) {
        clock.t += 16;
        game.update();
        if ((i * 7 + seed) % 11 > 1) continue;
        const targets = game.getTargets();
        game.handleLetter(i % 5 && targets.length ? targets[(i + seed) % targets.length].tile.letter : keys[(i * 13) % keys.length]);
      }
      falls += game.stats.falls;
      jumpFails += game.stats.jumpFails;
      const again = replay(SCORE_BOARD, seed, game.log)!;
      expect(again.player).toEqual(game.player);
      expect({ ...again.stats, startedAt: 0, finishedAt: 0 }).toEqual({ ...game.stats, startedAt: 0, finishedAt: 0 });
    }
    expect(falls).toBeGreaterThan(0);
    expect(jumpFails).toBeGreaterThan(0);
  });

  it("counts a jump that failed before time was up, even without a frame in between", () => {
    const seed = 3;
    const game = newGame(SCORE_BOARD, seed);
    let at = 0;
    while (!game.pendingJump) {
      const barrier = game.getTargets().find((t) => t.tile.obstacle?.type === "high_barrier");
      const other = game.getTargets().find((t) => t.direction === "forward" && t.tile.type !== "trap") ?? game.getTargets().find((t) => t.tile.type !== "trap")!;
      game.handleLetter((barrier ?? other).tile.letter, (at += 100));
    }
    game.update(SCORE_RUN_MS + 1000);
    expect(game.finished).toBe(true);
    expect(game.stats.jumpFails).toBe(1);
  });

  it("refuses logs that aren't a whole run", () => {
    const { log } = run("keys", 1);
    const change = (i: number, press: Partial<KeyPress>) => log.map((p, n) => (n === i ? { ...p, ...press } : p));
    expect(replay("keys", 1, log)).not.toBeNull();
    expect(replay("keys", 1, [])).toBeNull();
    expect(replay("keys", 1, log.slice(0, -1))).toBeNull(); // never reached the finish
    expect(replay("keys", 1, [...log, { key: "A", at: 1e6 }])).toBeNull(); // went on after it
    expect(replay("keys", 1, change(5, { at: 0 }))).toBeNull(); // back in time
    expect(replay("keys", 1, change(0, { at: 5 }))).toBeNull();
    expect(replay(SCORE_BOARD, 2, run(SCORE_BOARD, 1).log)?.player.score ?? 0).toBeLessThan(500); // another map
    expect(replay("nope", 1, log)).toBeNull();
  });

  it("refuses speeds nobody can type at", () => {
    expect(replay("keys", 1, run("keys", 1, 30).log)).toBeNull();
    expect(replay("keys", 1, run("keys", 1, 50).log)).not.toBeNull();
  });

  it("has no article named like the Score board", () => {
    expect(ARTICLES.some((a) => a.id === SCORE_BOARD)).toBe(false);
    expect(isBoard("rain")).toBe(true);
    expect(isBoard("easy")).toBe(false);
  });

  it("keeps results of this version comparable (a failure here means: raise the version of that board)", () => {
    const boards = [SCORE_BOARD, ...ARTICLES.map((a) => a.id)];
    const results = boards.map((board) => {
      const { log } = run(board, 42);
      return `${board} v${rulesVersion(board)} ${costOf(board, replay(board, 42, log)!)} ${log.length} ${log.slice(0, 12).map((p) => p.key).join("")}`;
    });
    expect(results).toMatchSnapshot();
  });
});
