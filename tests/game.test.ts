import { describe, expect, it } from "vitest";
import { Game } from "../src/game";
import { parseMap } from "../src/map";

const rows = ["VWXYZ", "PQRST", "KLMNO", "FGHIJ", "ABCDE"];
const make = () => new Game(parseMap(rows, { x: 2, y: 0 }), () => 0);

describe("Game", () => {
  it("moves forward/left/right on the matching letter", () => {
    const g = make();
    expect(g.getTargets().map((t) => t.tile.letter)).toEqual(["B", "H", "D"]);
    expect(g.handleLetter("h")).toMatchObject({ kind: "move", direction: "forward" });
    expect([g.player.x, g.player.y]).toEqual([2, 1]);
    expect(g.handleLetter("G")).toMatchObject({ kind: "move", direction: "left" });
    expect(g.handleLetter("H")).toMatchObject({ kind: "move", direction: "right" });
    expect(g.player.combo).toBe(3);
  });

  it("ignores non-letters and counts wrong letters as misses without moving", () => {
    const g = make();
    expect(g.handleLetter(" ")).toEqual({ kind: "ignored" });
    expect(g.handleLetter("Enter")).toEqual({ kind: "ignored" });
    g.handleLetter("H");
    expect(g.handleLetter("Z")).toEqual({ kind: "miss", letter: "Z" });
    expect(g.handleLetter("C")).toEqual({ kind: "miss", letter: "C" }); // backward: not allowed
    expect([g.player.x, g.player.y]).toEqual([2, 1]);
    expect(g.player.combo).toBe(0);
    expect(g.player.bestCombo).toBe(1);
    expect(g.stats.misses).toBe(2);
  });

  it("does not allow diagonal moves", () => {
    const g = make();
    expect(g.handleLetter("G").kind).toBe("miss");
    expect(g.handleLetter("I").kind).toBe("miss");
  });

  it("finishes on reaching the last row and then ignores input", () => {
    const g = make();
    for (const l of "HMRX") expect(g.handleLetter(l).kind).toBe("move");
    expect(g.finished).toBe(true);
    expect(g.getTargets()).toEqual([]);
    expect(g.handleLetter("W")).toEqual({ kind: "ignored" });
  });
});
