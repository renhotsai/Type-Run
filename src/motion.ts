import type { SpecialAction } from "./types";

/** Jumps are told apart: a leap goes over a ditch, a hop gets onto a hurdle, "jump" off it to the other side and a tumble back down. */
export type Stunt = SpecialAction | "leap" | "hop" | "tumble";

export interface Spot {
  x: number;
  z: number;
}

interface Leg {
  from: Spot;
  to: Spot;
  length: number;
  action: Stunt;
}

/** Units per second for one step at a time: an even pace, without a dash at the start. */
const PACE = 6.8;
/** Added for every unit typed ahead, to catch up. */
const HURRY = 5;
/** Only the last bit of the way slows down. */
const EASE = 12;
const MIN_SPEED = 2.4;
/** How fast the runner picks up and loses speed; higher is snappier. */
const RESPONSE = 22;

/**
 * Passing an obstacle takes its time, so every part of the move can be seen.
 * `way` says how far the runner has come (0 to 1) at which moment (0 to 1).
 */
const STUNTS: Partial<Record<Stunt, { seconds: number; way: ReadonlyArray<readonly [time: number, part: number]> }>> = {
  slide: { seconds: 0.72, way: [[0, 0], [0.2, 0.28], [0.72, 0.85], [1, 1]] },
  // Up against the platform, almost still while pulling up, then a run across and down.
  climb: { seconds: 0.9, way: [[0, 0], [0.2, 0.36], [0.46, 0.47], [0.74, 0.8], [0.9, 0.97], [1, 1]] },
  hop: { seconds: 0.34, way: [[0, 0], [0.85, 1], [1, 1]] },
  jump: { seconds: 0.55, way: [[0, 0], [0.7, 0.95], [1, 1]] },
  tumble: { seconds: 0.75, way: [[0, 0], [0.5, 0.85], [1, 1]] },
  leap: { seconds: 0.66, way: [[0, 0], [0.72, 0.91], [1, 1]] },
};
/**
 * How much faster a move goes with this many units typed ahead: hardly for a step
 * or two, so it can be seen, and then steeply, so the runner never falls far behind.
 */
const stuntRate = (ahead: number) => 1 + 0.25 * ahead + 0.12 * ahead ** 2;

/**
 * Where the runner is drawn. The game moves a whole step at once; this walks the
 * same steps one after another without stopping in between, and hurries when the
 * typing gets ahead. It never holds the game up.
 */
export class Motion {
  /** Units per second along the path. */
  speed = 0;
  /** Direction of the last movement; stays put while standing. */
  heading: Spot = { x: 0, z: -1 };
  private legs: Leg[] = [];
  private done = 0;
  /** How far into the stunt of the current leg, 0 to 1. */
  private time = 0;

  constructor(private spot: Spot) {}

  get position(): Spot {
    const leg = this.legs[0];
    if (!leg) return this.spot;
    const t = this.done / leg.length;
    return { x: leg.from.x + (leg.to.x - leg.from.x) * t, z: leg.from.z + (leg.to.z - leg.from.z) * t };
  }

  get moving(): boolean {
    return this.legs.length > 0;
  }

  /** The obstacle being passed and how much of the move is over, 0 to 1 in time. */
  get passing(): { action: Stunt; progress: number } | null {
    const leg = this.legs[0];
    return leg && leg.action !== "none" ? { action: leg.action, progress: this.time } : null;
  }

  /** Where the runner stands when everything is walked. */
  get target(): Spot {
    return this.legs.at(-1)?.to ?? this.spot;
  }

  go(to: Spot, action: Stunt): void {
    const from = this.target;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length) this.legs.push({ from, to, length, action });
  }

  /** Returns the obstacles that were left behind during this step. */
  advance(dt: number): Stunt[] {
    const passed: Stunt[] = [];
    const [leg] = this.legs;
    if (!leg) {
      this.speed = 0;
      return passed;
    }
    const ahead = this.legs.reduce((sum, { length }) => sum + length, -leg.length);
    const stunt = STUNTS[leg.action];
    if (stunt) {
      this.time += (dt / stunt.seconds) * stuntRate(ahead);
      const before = this.done;
      this.done = this.time >= 1 ? leg.length : partAt(stunt.way, this.time) * leg.length;
      if (dt > 0) this.speed = (this.done - before) / dt;
    } else {
      const left = leg.length - this.done + ahead;
      const wanted = Math.max(MIN_SPEED, Math.min(left * EASE, PACE + ahead * HURRY));
      this.speed += (wanted - this.speed) * (1 - Math.exp(-RESPONSE * dt));
      this.done += this.speed * dt;
    }
    // A stunt starts from its beginning, so what is left over is only passed on to a plain step.
    while (this.legs.length && this.done >= this.legs[0].length) {
      const over = this.legs.shift()!;
      this.done = this.legs[0]?.action === "none" ? this.done - over.length : 0;
      this.time = 0;
      this.spot = over.to;
      this.heading = headingOf(over);
      if (over.action !== "none") passed.push(over.action);
    }
    if (this.legs.length) this.heading = headingOf(this.legs[0]);
    return passed;
  }
}

function partAt(way: ReadonlyArray<readonly [number, number]>, time: number): number {
  const i = way.findIndex(([t]) => t > time);
  if (i < 0) return 1;
  const [t0, p0] = way[i - 1];
  const [t1, p1] = way[i];
  return p0 + ((p1 - p0) * (time - t0)) / (t1 - t0);
}

function headingOf({ from, to, length }: Leg): Spot {
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
}
