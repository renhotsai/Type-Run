import type { SpecialAction } from "./types";

/** Jumps are told apart: a leap goes over a ditch, a jump over a hurdle. */
export type Stunt = SpecialAction | "leap";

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

/** Slower on obstacles, so there is time to see the move. */
const EASE = 9;
const EASE_ACTION = 5.5;
const MIN_SPEED = 2.2;
/** How fast the runner picks up and loses speed; higher is snappier. */
const RESPONSE = 26;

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

  /** The obstacle being passed and how far along it is, 0 to 1. */
  get passing(): { action: Stunt; progress: number } | null {
    const leg = this.legs[0];
    return leg && leg.action !== "none" ? { action: leg.action, progress: this.done / leg.length } : null;
  }

  go(to: Spot, action: Stunt): void {
    const from = this.legs.at(-1)?.to ?? this.spot;
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length) this.legs.push({ from, to, length, action });
  }

  /** Returns the obstacles that were left behind during this step. */
  advance(dt: number): Stunt[] {
    const passed: Stunt[] = [];
    if (!this.legs.length) {
      this.speed = 0;
      return passed;
    }
    const left = this.legs.reduce((sum, leg) => sum + leg.length, -this.done);
    const wanted = Math.max(MIN_SPEED, left * (this.legs[0].action === "none" ? EASE : EASE_ACTION));
    this.speed += (wanted - this.speed) * (1 - Math.exp(-RESPONSE * dt));
    this.done += this.speed * dt;
    while (this.legs.length && this.done >= this.legs[0].length) {
      const leg = this.legs.shift()!;
      this.done -= leg.length;
      this.spot = leg.to;
      this.heading = headingOf(leg);
      if (leg.action !== "none") passed.push(leg.action);
    }
    if (this.legs.length) this.heading = headingOf(this.legs[0]);
    else this.done = 0;
    return passed;
  }
}

function headingOf({ from, to, length }: Leg): Spot {
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
}
