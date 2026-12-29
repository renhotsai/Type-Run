import { Mesh } from "three";
import { ROW, coolerGeometry, edges, roofGeometry, roofMaterials } from "./props";
import { standing } from "./runner";
import type { Shot, Stage } from "./stage";

const ROOF_WIDTH = 6.5;
/** Turned a little, so the bag and the front show their shape. */
const BACK = -0.4;
const FRONT = Math.PI - 0.4;

/** The runner up close on a quiet roof, seen from behind like in a run until told to turn around. */
export class WardrobeScene {
  private facing = BACK;
  private turn = 0;
  private last = performance.now();

  /** `aside` is how much of the right side of the window is covered, in pixels. */
  constructor(
    private stage: Stage,
    aside: () => number,
  ) {
    const shot: Shot = { height: 1.15, back: 2.05, ahead: 1.2, up: 0.24, minAspect: 0.9, aside };
    const world = stage.course(shot);
    const add = (geometry: Mesh["geometry"], material: Mesh["material"], x: number, z: number) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      world.add(mesh);
      return mesh;
    };
    const roof = (look: number, near: number, far: number) => add(roofGeometry, roofMaterials[look], 0, (near + far) / 2).scale.set(ROOF_WIDTH, 1, (near - far) / ROW);
    roof(3 % roofMaterials.length, 6, -4.4);
    roof(0, -5.9, -40);
    for (let z = 3.4; z > -4; z -= 1.3) add(edges, stage.painted, 0, z).scale.x = ROOF_WIDTH / 5.1;
    for (const [x, z] of [[-2.2, -2.8], [2.1, -3.3], [-1.8, -8.5], [1.9, -11]]) add(coolerGeometry, stage.painted, x, z).castShadow = true;

    stage.cut(0, 0);
    stage.dust.clear();
    stage.runner.seeStars(null);
  }

  turnAround(): void {
    this.facing = this.facing === BACK ? FRONT : BACK;
  }

  frame(now: number): void {
    const elapsed = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    const { stage } = this;
    const { runner } = stage;
    this.turn += (this.facing - this.turn) * (stage.calm ? 1 : 1 - Math.exp(-9 * dt));
    runner.take(standing(now / 1000), dt, 12);
    runner.root.position.set(0, 0, 0);
    runner.root.rotation.set(0, this.turn, 0);
    stage.dust.update(dt);
    stage.follow(0, 0, 0, dt);
    stage.render(elapsed);
  }
}
