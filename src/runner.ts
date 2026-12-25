import { CapsuleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, ShapeGeometry, SphereGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const HOODIE = "#e23d3d";
const PANTS = "#26345c";
const SKIN = "#8d5a3b";
const HAIR = "#23202e";
const SHOES = "#ffffff";
const BAG = "#f2a51f";

const LEG = 0.27;
const ARM = 0.21;
const HIP_HEIGHT = 0.6;

/** Joint angles in radians. For arms, legs and elbows forward is positive, for the body and knees backward is. */
const STAND = {
  hip: HIP_HEIGHT,
  tilt: 0,
  torso: -0.06,
  head: 0,
  legL: 0.05,
  kneeL: -0.08,
  legR: -0.05,
  kneeR: -0.08,
  spreadL: 0.08,
  spreadR: 0.08,
  armL: 0,
  elbowL: 0.35,
  armR: 0,
  elbowR: 0.35,
  outL: 0.2,
  outR: 0.2,
};
export type Pose = typeof STAND;
const pose = (changes: Partial<Pose>): Pose => ({ ...STAND, ...changes });

const POSES = {
  leap: pose({ torso: -0.3, legL: 1.05, kneeL: -0.7, legR: -0.4, kneeR: -0.7, armL: -0.6, armR: 1.3, outL: 0.5, outR: 0.3 }),
  /** Knees to the chest and arms up, the highest point of a double jump. */
  tuck: pose({ torso: -0.3, head: 0.15, legL: 1.75, kneeL: -2, legR: 1.55, kneeR: -2, armL: 2.3, armR: 2.3, elbowL: 0.4, elbowR: 0.4, outL: 0.6, outR: 0.6 }),
  slide: pose({ hip: 0.2, tilt: 0.95, torso: 0.1, head: -0.6, legL: 0.5, kneeL: -0.1, legR: 1.15, kneeR: -1.5, armL: -0.9, outL: 0.7, armR: 1, elbowR: 0.6 }),
  /** Hands on the wall, legs tucked up beside them. */
  vault: pose({ torso: -0.75, head: 0.4, legL: 1.35, kneeL: -1.7, legR: 1.1, kneeR: -1.7, armL: 0.7, armR: 0.7, elbowL: 0.1, elbowR: 0.1 }),
  /** Hanging from the edge, one knee up, about to get on top. */
  pull: pose({ torso: -0.15, head: 0.35, legL: 1.5, kneeL: -1.9, legR: 0.15, kneeR: -0.7, armL: 2.2, armR: 2.2, elbowL: 0.9, elbowR: 0.9 }),
  drop: pose({ torso: -0.15, legL: 0.6, kneeL: -0.8, legR: 0.2, kneeR: -0.6, armL: 0.7, armR: 0.7, outL: 1, outR: 1 }),
  /** Getting up from a slide with a hand on the floor. */
  rise: pose({ hip: 0.36, tilt: 0.1, torso: -0.5, legL: 1.35, kneeL: -1.6, legR: 0.1, kneeR: -1.7, armL: -0.7, elbowL: 0.1, outL: 0.5, armR: 0.8, elbowR: 1.2 }),
  land: pose({ hip: 0.5, torso: -0.35, legL: 0.75, kneeL: -0.9, legR: 0, kneeR: -0.7, armL: -0.3, armR: 0.6, outL: 0.35, outR: 0.35 }),
  reach: pose({ torso: -0.1, legL: 1.2, kneeL: -1.5, legR: -0.2, armL: 2.7, armR: 2.7, elbowL: 0.1, elbowR: 0.1 }),
  fall: pose({ torso: 0.1, legL: 0.6, kneeL: -0.8, legR: -0.3, kneeR: -0.9, armL: 2.8, armR: 2.6, outL: 0.6, outR: 0.6 }),
  /** On the back with the legs in the air. */
  tumble: pose({ hip: 0.2, tilt: 1.35, torso: 0.1, head: -0.5, legL: 0.9, kneeL: -0.7, legR: 0.5, kneeR: -0.4, armL: 2.2, armR: 1.9, outL: 0.8, outR: 0.8 }),
  dizzy: pose({ hip: 0.5, torso: -0.6, head: -0.3, legL: 0.6, kneeL: -0.9, legR: 0.3, kneeR: -0.8, armL: 0.6, armR: 0.6, elbowL: 0.3, elbowR: 0.3 }),
  cheer: pose({ torso: 0.08, head: 0.15, armL: 2.8, armR: 2.8, elbowL: 0.1, elbowR: 0.1, outL: 0.45, outR: 0.45 }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

/** The person on the roof: a few simple shapes on joints. Faces away from the camera. */
export class Runner {
  readonly root = new Group();
  private hips = new Group();
  private torso = new Group();
  private head = new Group();
  private legs = [limb(0.075, LEG, PANTS), limb(0.075, LEG, PANTS)];
  private arms = [limb(0.055, ARM, HOODIE), limb(0.055, ARM, HOODIE)];
  private stars = new Group();
  private now: Pose = { ...STAND };

  constructor() {
    this.root.add(this.hips);
    this.hips.add(this.torso, part(new CapsuleGeometry(0.13, 0.06, 6, 14), PANTS));

    const chest = part(new CapsuleGeometry(0.15, 0.2, 6, 16), HOODIE);
    chest.position.y = 0.2;
    const bag = part(new RoundedBoxGeometry(0.23, 0.29, 0.13, 2, 0.04), BAG);
    bag.position.set(0, 0.22, 0.18);
    this.head.position.y = 0.44;
    const face = part(new SphereGeometry(0.16, 20, 16), SKIN);
    const hair = part(new SphereGeometry(0.176, 20, 16, 0, Math.PI * 2, 0, 1.75), HAIR);
    face.position.y = hair.position.y = 0.13;
    hair.rotation.x = 0.45;
    this.head.add(face, hair);
    this.torso.add(chest, bag, this.head);

    const geometry = starGeometry();
    const gold = new MeshBasicMaterial({ color: "#ffd23f", side: DoubleSide });
    for (let i = 0; i < 4; i++) this.stars.add(new Mesh(geometry, gold));
    this.stars.position.y = 0.48;
    this.stars.visible = false;
    this.head.add(this.stars);

    this.legs.forEach((leg, i) => {
      leg.upper.position.x = i ? 0.085 : -0.085;
      const shoe = part(new RoundedBoxGeometry(0.13, 0.1, 0.25, 2, 0.04), SHOES);
      shoe.position.set(0, -LEG - 0.02, -0.05);
      leg.lower.add(shoe);
      this.hips.add(leg.upper);
    });
    this.arms.forEach((arm, i) => {
      arm.upper.position.set(i ? 0.18 : -0.18, 0.33, 0);
      const hand = part(new SphereGeometry(0.062, 12, 10), SKIN);
      hand.position.y = -ARM - 0.05;
      arm.lower.add(hand);
      this.torso.add(arm.upper);
    });
    this.apply();
  }

  /** Ease toward a pose, quickly enough that one move runs into the next. */
  take(name: PoseName | Pose, dt: number, rate = 20): void {
    const target = typeof name === "string" ? POSES[name] : name;
    const share = 1 - Math.exp(-rate * dt);
    for (const joint of Object.keys(target) as Array<keyof Pose>) this.now[joint] += (target[joint] - this.now[joint]) * share;
    this.apply();
  }

  /** Stars circling over the head; null takes them away. */
  seeStars(seconds: number | null): void {
    this.stars.visible = seconds !== null;
    if (seconds === null) return;
    this.stars.children.forEach((star, i) => {
      const angle = seconds * 6 + (i * Math.PI * 2) / this.stars.children.length;
      star.position.set(0.34 * Math.cos(angle), 0.03 * Math.sin(angle * 2), 0.34 * Math.sin(angle));
      star.rotation.z = seconds * 4 + i;
    });
  }

  private apply(): void {
    const p = this.now;
    this.hips.position.y = p.hip;
    this.hips.rotation.x = p.tilt;
    this.torso.rotation.x = p.torso;
    this.head.rotation.x = p.head;
    const [legL, legR] = this.legs;
    legL.upper.rotation.set(p.legL, 0, -p.spreadL);
    legR.upper.rotation.set(p.legR, 0, p.spreadR);
    legL.lower.rotation.x = p.kneeL;
    legR.lower.rotation.x = p.kneeR;
    const [armL, armR] = this.arms;
    armL.upper.rotation.set(p.armL, 0, -p.outL);
    armR.upper.rotation.set(p.armR, 0, p.outR);
    armL.lower.rotation.x = p.elbowL;
    armR.lower.rotation.x = p.elbowR;
  }
}

/** The run cycle; `effort` goes from a jog (0) to a sprint (1). */
export function running(phase: number, effort: number): Pose {
  const swing = Math.sin(phase);
  const lift = Math.cos(phase);
  const reach = 0.65 + 0.4 * effort;
  return pose({
    hip: HIP_HEIGHT - 0.03 + 0.05 * Math.abs(lift),
    torso: -0.18 - 0.2 * effort,
    head: 0.12,
    legL: 0.2 + reach * swing,
    legR: 0.2 - reach * swing,
    kneeL: -0.25 - 1.35 * Math.max(0, lift),
    kneeR: -0.25 - 1.35 * Math.max(0, -lift),
    armL: -reach * swing,
    armR: reach * swing,
    elbowL: 1.55,
    elbowR: 1.55,
  });
}

/** Pushing off to one side: the legs open and close instead of swinging. */
export function sidestep(phase: number, side: number): Pose {
  const open = 0.5 + 0.5 * Math.sin(phase);
  const lead = 0.25 + 0.65 * open;
  const trail = 0.15 + 0.45 * open;
  return pose({
    hip: HIP_HEIGHT - 0.1,
    torso: -0.3,
    legL: 0.35,
    kneeL: -0.6,
    legR: 0.35,
    kneeR: -0.6,
    spreadL: side < 0 ? lead : trail,
    spreadR: side < 0 ? trail : lead,
    outL: 0.95,
    outR: 0.95,
    elbowL: 0.9,
    elbowR: 0.9,
  });
}

export function standing(time: number): Pose {
  const breath = Math.sin(time * 2.6);
  return pose({ hip: HIP_HEIGHT - 0.01 + 0.008 * breath, torso: -0.08 + 0.02 * breath, armL: 0.05 * breath, armR: -0.05 * breath });
}

/** On top of a rail, arms out, about to lose it. */
export function balancing(seconds: number): Pose {
  const sway = Math.sin(seconds * 14);
  return pose({
    hip: HIP_HEIGHT - 0.1,
    torso: -0.2 + 0.08 * sway,
    legL: 0.5,
    kneeL: -0.75,
    legR: 0.3,
    kneeR: -0.75,
    outL: 1.35 + 0.35 * sway,
    outR: 1.35 - 0.35 * sway,
    elbowL: 0.15,
    elbowR: 0.15,
  });
}

/** Staggering on the spot with a rolling head and arms out for balance. */
export function dizzy(seconds: number): Pose {
  const sway = Math.sin(seconds * 9);
  const roll = Math.cos(seconds * 9);
  return pose({
    hip: HIP_HEIGHT - 0.08 + 0.02 * roll,
    torso: -0.1 + 0.16 * roll,
    head: 0.25 * roll,
    legL: 0.25 + 0.2 * sway,
    kneeL: -0.5,
    legR: 0.25 - 0.2 * sway,
    kneeR: -0.5,
    spreadL: 0.22,
    spreadR: 0.22,
    armL: 0.3 * sway,
    armR: -0.3 * sway,
    elbowL: 0.5,
    elbowR: 0.5,
    outL: 0.8 + 0.35 * sway,
    outR: 0.8 - 0.35 * sway,
  });
}

function starGeometry(): ShapeGeometry {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? 0.055 : 0.125;
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    if (i) shape.lineTo(radius * Math.cos(angle), radius * Math.sin(angle));
    else shape.moveTo(radius * Math.cos(angle), radius * Math.sin(angle));
  }
  return new ShapeGeometry(shape);
}

function part(geometry: BufferGeometry, color: string): Mesh {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Two bones that hang down from their joints. */
function limb(radius: number, length: number, color: string): { upper: Group; lower: Group } {
  const bone = () => {
    const mesh = part(new CapsuleGeometry(radius, length, 6, 12), color);
    mesh.position.y = -length / 2;
    const joint = new Group();
    joint.add(mesh);
    return joint;
  };
  const upper = bone();
  const lower = bone();
  lower.position.y = -length;
  upper.add(lower);
  return { upper, lower };
}
