import { Group, Mesh, PlaneGeometry, type BufferGeometry, type Material } from "three";
import { shaftMaterial } from "./hole";
import { Motion } from "./motion";
import { PROPS, ROW, coolerGeometry, edges, holedRoofGeometry, roofGeometry, roofMaterials, shaftGeometry } from "./props";
import { running, standing } from "./runner";
import { box, build, post } from "./shapes";
import { playSteps } from "./sound";
import type { Shot, Stage } from "./stage";

/** What waits on a lane behind its letter. */
export type Scenery = "hole" | "pipe" | "hurdle" | "platform";

/** A key to type and what it stands for: a letter, or the name of a key such as Enter. */
export interface Sign {
  key: string;
  name: string;
  note: string;
  /** On a yellow billboard, for the choice a new player should make. */
  highlight?: boolean;
}

export interface Lane extends Sign {
  scenery: Scenery;
}

const SHOT: Shot = { height: 3, back: 3.1, ahead: 2.2, up: 0.42, minAspect: 1.5 };
/** As wide as fits between the houses. */
const ROOF_WIDTH = 6.5;
const START = 0.35;
const LETTERS = -1.25;
const OBSTACLES = -2.6;
const BILLBOARDS = -3.42;
const ROOF_END = -4.4;
/** A tile with the name of a key on it, far enough ahead to read it over the runner's head. */
const KEY = { width: 2.4, depth: 1.1, z: -1.55 };
const BOARD_HEIGHT = 0.95;
const BOARD_BOTTOM = 0.72;
/** The small signs around the runner, low enough to see the lanes over them. `to` is 1 on the right and -1 on the left. */
const SIDE = { letterSize: 0.72, height: 0.48, bottom: 0.1 };
const SIDES = [
  { to: 1, letter: 1, x: 2.02, width: 1.24, z: 0.22 },
  { to: -1, letter: 1, x: 2.02, width: 1.24, z: 0.22 },
  { to: 1, letter: 1.58, x: 2.5, width: 1.06, z: -1.35 },
];

const letterGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const faceGeometry = new PlaneGeometry(1, 1);
const frameGeometry = build([box(1, 1, 0.08, "#33406b", 0, 0, 0)]);
const legsGeometry = build([-0.32, 0.32].map((x) => post(0.035, BOARD_BOTTOM + 0.1, "#33406b", x, BOARD_BOTTOM / 2, 0)));
const PROP: Record<Exclude<Scenery, "hole">, BufferGeometry> = {
  pipe: PROPS.low_barrier!,
  hurdle: PROPS.high_barrier!,
  platform: PROPS.wall!,
};

/** The roof where the player picks a lane: the runner waits, and runs to the letter that is typed. */
export class MenuScene {
  private world: Group;
  private motion = new Motion({ x: 0, z: START + 1.6 });
  private letters: Mesh[] = [];
  private phase = 0;
  private turn = 0;
  private picked = -1;
  private last = performance.now();
  readonly spacing: number;

  constructor(
    private stage: Stage,
    private lanes: readonly Lane[],
    look: number,
    private sides: readonly Sign[] = [],
  ) {
    this.world = stage.course(SHOT);
    this.spacing = Math.min(lanes.some(({ key }) => key.length > 1) ? 3.2 : 2.1, ROOF_WIDTH / lanes.length);
    const roof = roofMaterials[look % roofMaterials.length];
    this.floor(roof, 0, ROOF_WIDTH, 8, OBSTACLES + ROW / 2);
    this.floor(roof, 0, ROOF_WIDTH, OBSTACLES - ROW / 2, ROOF_END);
    this.addNextRoof(roofMaterials[(look + 1) % roofMaterials.length]);
    for (const z of [6, 4.7, 3.4, 2.1, 0.8, -0.5, -1.8, -3.1, -3.75]) {
      const edge = this.add(edges, stage.painted, 0, 0, z);
      edge.scale.x = ROOF_WIDTH / 5.1;
    }

    let filled = -ROOF_WIDTH / 2;
    lanes.forEach((lane, i) => {
      const x = this.laneX(i);
      if (lane.scenery === "hole") {
        this.floor(roof, (filled + x - 0.5) / 2, x - 0.5 - filled, OBSTACLES + ROW / 2, OBSTACLES - ROW / 2);
        this.add(holedRoofGeometry, roof, x, 0, OBSTACLES).castShadow = false;
        this.add(shaftGeometry, shaftMaterial, x, 0, OBSTACLES).castShadow = false;
        filled = x + 0.5;
      } else {
        // The hurdle stands at the far side of its tile.
        const prop = this.add(PROP[lane.scenery], stage.painted, x, 0, OBSTACLES + (lane.scenery === "hurdle" ? 0.45 : 0));
        prop.scale.x = Math.min(1.4, this.spacing * 0.8);
      }
      if (lane.key.length > 1) this.addLetter(x, KEY.z, KEY.width, KEY.depth);
      else this.addLetter(x, LETTERS, Math.min(1.35, this.spacing * 0.86), 1.3);
      const width = this.spacing * 0.93;
      this.add(legsGeometry, stage.painted, x, 0, BILLBOARDS).scale.x = width;
      this.addBillboard(lane, x, BOARD_BOTTOM, BILLBOARDS, width, BOARD_HEIGHT);
    });
    sides.forEach((side, i) => {
      const { to, letter, x, width, z } = SIDES[i];
      this.addLetter(to * letter, z, SIDE.letterSize, SIDE.letterSize);
      this.addBillboard(side, to * x, SIDE.bottom, z, width, SIDE.height);
    });
    this.floor(roof, (filled + ROOF_WIDTH / 2) / 2, ROOF_WIDTH / 2 - filled, OBSTACLES + ROW / 2, OBSTACLES - ROW / 2);
    this.point(-1);

    stage.cut(0, 0);
    stage.dust.clear();
    stage.runner.take(standing(0), 1);
    stage.runner.seeStars(null);
    this.motion.go({ x: 0, z: START }, "none"); // comes running in
    if (stage.calm) this.motion.advance(10);
  }

  private laneX(i: number): number {
    return (i - (this.lanes.length - 1) / 2) * this.spacing;
  }

  private add(geometry: BufferGeometry, material: Material, x: number, y: number, z: number): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    this.world.add(mesh);
    return mesh;
  }

  /** From one z to a smaller one. The geometry is shared, so nothing piles up from menu to menu. */
  private floor(material: Material, x: number, width: number, near: number, far: number): void {
    const mesh = this.add(roofGeometry, material, x, 0, (near + far) / 2);
    mesh.scale.set(width + 0.005, 1, (near - far) / ROW);
    mesh.castShadow = false;
  }

  /** Something to run to: the next house, with a few things on it. */
  private addNextRoof(material: Material): void {
    this.floor(material, 0, ROOF_WIDTH, ROOF_END - 1.5, -40);
    for (const [x, z] of [[-2.3, -8], [1.6, -10.5], [-0.6, -14], [2.4, -17], [-2.2, -21]]) {
      this.add(coolerGeometry, this.stage.painted, x, 0, z);
    }
    for (const [x, z] of [[1.9, -7.4], [-1.4, -11.2], [0.9, -15.5]]) this.add(PROP.hurdle, this.stage.painted, x, 0, z);
  }

  private addLetter(x: number, z: number, width: number, depth: number): void {
    const letter = this.add(letterGeometry, this.stage.painted, x, 0.012, z);
    letter.scale.set(width, 1, depth);
    letter.castShadow = letter.receiveShadow = false;
    this.letters.push(letter);
  }

  private addBillboard({ name, note, highlight }: Sign, x: number, bottom: number, z: number, width: number, height: number): void {
    const middle = bottom + height / 2;
    this.add(frameGeometry, this.stage.painted, x, middle, z).scale.set(width + 0.1, height + 0.12, 1);
    const face = this.add(faceGeometry, this.stage.labels.billboard(name, note, width, height, highlight), x, middle, z + 0.045);
    face.scale.set(width, height, 1);
    face.castShadow = false;
  }

  /** Light up the choice under the mouse or the keyboard focus; -1 for none. The side signs come after the lanes. */
  point(choice: number): void {
    this.letters.forEach((letter, i) => {
      const mark = i === this.picked || (this.picked < 0 && i === choice) ? "armed" : "target";
      const { key } = this.lanes[i] ?? this.sides[i - this.lanes.length];
      const { labels } = this.stage;
      letter.material = key.length > 1 ? labels.key(key, mark) : labels.floor({ letter: key, mark, hole: false });
    });
  }

  pick(choice: number): void {
    this.picked = choice;
    this.point(choice);
    const { x, z } = this.letters[choice].position;
    this.motion.go({ x, z: z + 0.1 }, "none");
    if (this.stage.calm) this.motion.advance(10);
  }

  /** The outline of a choice in the picture, in pixels: around its billboard and its letter. */
  outline(choice: number): Array<{ x: number; y: number }> {
    if (choice >= this.lanes.length) {
      const { to, letter, x, width, z } = SIDES[choice - this.lanes.length];
      const left = letter - SIDE.letterSize / 2;
      const right = x + width / 2 + 0.05;
      const top = SIDE.bottom + SIDE.height + 0.06;
      return [
        this.stage.locate(to * left, 0, z - SIDE.letterSize / 2),
        this.stage.locate(to * (x - width / 2 - 0.05), top, z),
        this.stage.locate(to * right, top, z),
        this.stage.locate(to * right, 0, z),
        this.stage.locate(to * (letter + SIDE.letterSize / 2), 0, z + SIDE.letterSize / 2),
        this.stage.locate(to * left, 0, z + SIDE.letterSize / 2),
      ];
    }
    const x = this.laneX(choice);
    const half = this.spacing / 2;
    const side = (to: number) => [
      this.stage.locate(x + to, BOARD_BOTTOM + BOARD_HEIGHT, BILLBOARDS),
      this.stage.locate(x + to, BOARD_BOTTOM, BILLBOARDS),
      this.stage.locate(x + to, 0, LETTERS - 0.65),
      this.stage.locate(x + to, 0, LETTERS + 0.65),
    ];
    return [...side(-half), ...side(half).reverse()];
  }

  /** Around the runner on the starting place. */
  runnerOutline(): Array<{ x: number; y: number }> {
    return [[-0.3, 1.05], [0.3, 1.05], [0.3, 0], [-0.3, 0]].map(([x, y]) => this.stage.locate(x, y, START));
  }

  frame(now: number): void {
    const elapsed = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    const { motion, stage } = this;
    const { runner } = stage;
    motion.advance(dt);
    const { x, z } = motion.position;
    const before = this.phase;
    this.phase += motion.speed * dt * 3.1;
    playSteps(before, this.phase);
    runner.take(motion.moving ? running(this.phase, 0.5) : standing(now / 1000), dt, motion.moving ? 26 : 12);
    const yaw = motion.moving ? -Math.atan2(motion.heading.x, -motion.heading.z) * 0.7 : 0;
    this.turn += (yaw - this.turn) * (1 - Math.exp(-16 * dt));
    runner.root.position.set(x, 0, z);
    runner.root.rotation.set(0, this.turn, 0);
    stage.dust.update(dt);
    stage.follow(0, 0, 0, dt);
    stage.render(elapsed);
  }
}
