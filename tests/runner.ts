import type { ArticleCourse } from "../src/articleCourse";
import type { Game } from "../src/game";
import type { Point, Target } from "../src/types";

/** Play a whole run at a steady pace, the way a player without mistakes would. */
export function playThrough(game: Game, msPerKey: number): void {
  for (let at = 0; !game.finished; at += msPerKey) {
    if (game.timeLimitMs !== null && at >= game.timeLimitMs) {
      game.update(at);
      return;
    }
    const jump = game.pendingJump;
    const key = jump ? (game.course.jumpKey(jump.tile) ?? jump.tile.letter) : nextStep(game).tile.letter;
    game.handleLetter(key, at);
  }
}

function nextStep(game: Game): Target {
  const targets = game.getTargets().filter((t) => t.tile.type !== "trap");
  const { text, next } = game.course as Partial<ArticleCourse>;
  if (text) return targets.find((t) => t.tile.letter === text[next!].toUpperCase())!;
  const leadsForward = (t: Target): boolean => {
    let pos: Point = t.landing;
    for (;;) {
      const ahead = game.course.targetsFrom(pos).filter((n) => n.tile.type !== "trap");
      if (ahead.some((n) => n.landing.y > pos.y)) return true;
      const on = ahead.find((n) => n.direction === t.direction);
      if (!on) return false;
      pos = on.landing;
    }
  };
  return targets.find((t) => t.direction === "forward") ?? targets.find(leadsForward)!;
}
