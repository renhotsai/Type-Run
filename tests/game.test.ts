import { describe, expect, it } from "vitest";
import { CRASH_LOCK_MS, Game, TRAP_LOCK_MS } from "../src/game";
import { mapCourse, parseMap } from "../src/map";

const JUMP_WINDOW_MS = 500;

const rows = ["VWXYZ", "PQRST", "KLMNO", "FGHIJ", "ABCDE"];
const make = () => new Game(mapCourse(parseMap(rows, { x: 2, y: 0 })), () => 0);

describe("Game", () => {
  it("moves forward/left/right on the matching letter", () => {
    const g = make();
    expect(g.getTargets().map((t) => t.tile.letter)).toEqual(["B", "H", "D"]);
    expect(g.handleLetter("h")).toMatchObject({ kind: "move", direction: "forward" });
    expect([g.player.x, g.player.y]).toEqual([2, 1]);
    expect(g.handleLetter("G")).toMatchObject({ kind: "move", direction: "left" });
    expect(g.handleLetter("H")).toMatchObject({ kind: "move", direction: "right" });
    expect(g.player.combo).toBe(1); // only steps forward count
  });

  it("ignores other keys and counts wrong letters and symbols as misses without moving", () => {
    const g = make();
    expect(g.handleLetter("1")).toEqual({ kind: "ignored" });
    expect(g.handleLetter("Enter")).toEqual({ kind: "ignored" });
    g.handleLetter("H");
    expect(g.handleLetter("Z")).toEqual({ kind: "miss", letter: "Z" });
    expect(g.handleLetter("C")).toEqual({ kind: "miss", letter: "C" }); // backward: not allowed
    expect([g.player.x, g.player.y]).toEqual([2, 1]);
    expect(g.player.combo).toBe(0);
    expect(g.player.bestCombo).toBe(1);
    expect(g.handleLetter(" ")).toEqual({ kind: "miss", letter: " " });
    expect(g.stats.misses).toBe(3);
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

describe("obstacles", () => {
  // From H: left G is a hole, forward M is a barrier, right I is a normal tile.
  const setup = () => {
    const clock = { t: 0 };
    const g = new Game(mapCourse(parseMap(["ABCDE", "VWX2YZ", "KLPNO", "PQM2RS", "FGoHIJ"], { x: 2, y: 0 })), () => clock.t);
    return { g, clock, pos: () => [g.player.x, g.player.y] };
  };

  it("trap hole: puts the player back and locks typing for 2 s while the timer runs", () => {
    const { g, clock, pos } = setup();
    expect(g.handleLetter("G")).toMatchObject({ kind: "fall", tile: { letter: "G" } });
    expect(pos()).toEqual([2, 0]);
    expect(g.lockRemainingMs).toBe(TRAP_LOCK_MS);
    clock.t = TRAP_LOCK_MS - 1;
    expect(g.handleLetter("I")).toEqual({ kind: "ignored" });
    expect(g.handleLetter("Z")).toEqual({ kind: "ignored" });
    clock.t = TRAP_LOCK_MS;
    expect(g.lockRemainingMs).toBe(0);
    expect(g.handleLetter("I").kind).toBe("move");
    expect(g.stats).toMatchObject({ falls: 1, misses: 0, moves: 1, startedAt: 0 });
  });

  it("restarting clears the lock and a pending jump", () => {
    const { g } = setup();
    g.handleLetter("G");
    g.reset();
    expect(g.lockRemainingMs).toBe(0);
    g.handleLetter("M");
    g.reset();
    expect(g.pendingJump).toBeNull();
    expect(g.stats).toMatchObject({ falls: 0, crashes: 0 });
  });

  it("high barrier: the second tap within the window jumps, landing past the barrier as one move", () => {
    const { g, clock, pos } = setup();
    expect(g.handleLetter("M").kind).toBe("jump-start");
    expect(pos()).toEqual([2, 0]);
    clock.t = JUMP_WINDOW_MS;
    expect(g.update()).toBeNull();
    expect(g.handleLetter("M")).toMatchObject({ kind: "move", action: "jump", direction: "forward" });
    expect(pos()).toEqual([2, 2]);
    expect(g.stats).toMatchObject({ moves: 1, crashes: 0 });
  });

  it("high barrier: a wrong second key crashes, which locks typing for 1 s and is not also a move or a miss", () => {
    const { g, clock, pos } = setup();
    g.handleLetter("M");
    expect(g.handleLetter("I")).toMatchObject({ kind: "crash", reason: "wrong-key" });
    expect(pos()).toEqual([2, 0]);
    expect(g.stats).toMatchObject({ crashes: 1, misses: 0, moves: 0 });
    expect(g.mistakes).toBe(0); // the lock is the penalty
    clock.t = CRASH_LOCK_MS - 1;
    expect(g.handleLetter("I").kind).toBe("ignored");
    clock.t = CRASH_LOCK_MS;
    expect(g.handleLetter("I").kind).toBe("move");
  });

  it("high barrier: running out of time fails once and a late tap starts over", () => {
    const { g, clock } = setup();
    g.handleLetter("M");
    clock.t = JUMP_WINDOW_MS + 1;
    expect(g.update()).toMatchObject({ kind: "crash", reason: "timeout" });
    expect(g.update()).toBeNull();
    clock.t = JUMP_WINDOW_MS + CRASH_LOCK_MS; // dizzy from when time ran out, however late that was noticed
    expect(g.handleLetter("M").kind).toBe("jump-start");
    clock.t += JUMP_WINDOW_MS + 1; // no update() before the next key
    expect(g.handleLetter("M").kind).toBe("ignored");
    expect(g.stats.crashes).toBe(2);
    clock.t += CRASH_LOCK_MS; // nor before this one
    expect(g.handleLetter("M").kind).toBe("jump-start");
  });

  it("a jump that runs out right before time is up counts, but leaves no lock on the finished run", () => {
    const clock = { t: 0 };
    const g = new Game(mapCourse(parseMap(["ABCDE", "KLPNO", "PQM2RS", "FGHIJ"], { x: 2, y: 0 })), () => clock.t, 600);
    g.handleLetter("M");
    clock.t = 605;
    expect(g.update()).toEqual({ kind: "time-up" });
    expect(g.stats.crashes).toBe(1);
    expect(g.lockRemainingMs).toBe(0);
  });

  it("a wrong key crashes into a wall or pipe straight ahead, but not into a gap", () => {
    for (const [row, kind] of [["=====", "crash"], ["-----", "crash"], ["_____", "miss"]] as const) {
      const clock = { t: 0 };
      const g = new Game(mapCourse(parseMap(["VWXYZ", row, "FGHIJ"], { x: 2, y: 0 })), () => clock.t);
      expect(g.handleLetter("Q").kind, row).toBe(kind);
      expect(g.lockRemainingMs, row).toBe(kind === "crash" ? CRASH_LOCK_MS : 0);
      expect(g.mistakes, row).toBe(kind === "crash" ? 0 : 1);
      clock.t = CRASH_LOCK_MS;
      expect(g.handleLetter({ "=": ".", "-": ",", _: " " }[row[0]]!).kind, row).toBe("move");
    }
  });

  it("can finish by jumping", () => {
    const { g } = setup();
    for (const l of "MMXX") g.handleLetter(l);
    expect(g.finished).toBe(true);
  });
});
