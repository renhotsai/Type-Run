import { describe, expect, it } from "vitest";
import { Game } from "../src/game";
import { getTargets, isObstacle, isWalkable, validateMap } from "../src/map";
import { tipAfter, tipAt, tutorialCourse, tutorialMap } from "../src/tutorial";
import { playThrough } from "./runner";

/** Type the keys, 100 ms apart, and return the last tip that came up. */
function typed(keys: string) {
  const clock = { t: 0 };
  const game = new Game(tutorialCourse(), () => clock.t);
  let tip = tipAt(0);
  for (const key of keys) {
    clock.t += 100;
    tip = tipAfter(game.handleLetter(key), game) ?? tip;
  }
  return { game, clock, tip };
}

describe("tutorial", () => {
  it("is a valid map that can be run without a mistake", () => {
    expect(validateMap(tutorialMap())).toEqual({ ok: true, errors: [] });
    const game = new Game(tutorialCourse(), () => 0);
    playThrough(game, 100);
    expect(game.finished).toBe(true);
    expect(game.mistakes + game.stats.falls).toBe(0);
  });

  it("lets nobody past a gap, pipe, wall or hurdle without its key", () => {
    const map = tutorialMap();
    const types = new Set<string>();
    for (let y = 0; y < map.length; y++) {
      const row = map.tiles.filter((t) => t.y === y);
      if (!row.some(isObstacle)) continue;
      expect(row.every((t) => t.obstacle?.type === row[0].obstacle!.type)).toBe(true);
      types.add(row[0].obstacle!.type);
    }
    expect(types).toEqual(new Set(["ditch", "low_barrier", "wall", "high_barrier"]));
  });

  it("leads everyone to a hole they have to go around", () => {
    const map = tutorialMap();
    const lanes = map.tiles.filter((t) => t.y === 3 && isWalkable(t)).map((t) => t.x);
    for (const x of lanes) {
      expect(getTargets(map, { x, y: 5 }).find((t) => t.direction === "forward")!.tile.type).toBe("trap");
    }
  });

  it("never takes a second tap of the letter just typed for the next step", () => {
    const map = tutorialMap();
    for (const tile of map.tiles.filter(isWalkable)) {
      for (const { tile: { letter, type }, landing } of getTargets(map, tile)) {
        if (/[A-Z]/.test(letter) && type !== "trap") expect(getTargets(map, landing).map((t) => t.tile.letter)).not.toContain(letter);
      }
    }
  });

  it("keeps the tip until the player gets it right, and names the right keys", () => {
    expect(typed("S").tip).toBe(tipAt(1));
    expect(typed("X").tip).toBe("Not that one. Try [P], [S] or [F].");
    const atGap = typed("SUNWFKSTR");
    expect(atGap.tip).toBe(tipAt(7));
    expect(typed("SUNWFKSTRX").tip).toBe("Not that one. Hit [Space]!");
    expect(typed("SUNWFKSTR ").tip).toBe(tipAt(9));
  });

  it("doesn't lock the keyboard after a fall", () => {
    const { game, tip } = typed("SUNWFKO");
    expect(game.stats.falls).toBe(1);
    expect(tip).toContain("2 seconds");
    expect(game.lockRemainingMs).toBe(0);
    expect(game.handleLetter("S").kind).toBe("move");
  });

  it("explains a crash into a pipe, without locking the keyboard", () => {
    const { game, tip } = typed("SUNWFKSTR LBX");
    expect(game.stats.crashes).toBe(1);
    expect(tip).toBe("Bonk! Hit comma [,]!");
    expect(game.lockRemainingMs).toBe(0);
  });

  it("explains a failed hurdle", () => {
    const keys = "SUNWFKSTR LB,NH.PD";
    expect(typed(keys).tip).toBe(tipAt(16));
    expect(typed(keys + "JX").tip).toBe("Wrong key! Type [J] twice, fast!");
    const { game, clock } = typed(keys + "J");
    clock.t += 501;
    expect(tipAfter(game.update()!, game)).toBe("Too slow! Type [J] twice, fast!");
    expect(typed(keys + "JJ").tip).toBe(tipAt(18));
  });
});
