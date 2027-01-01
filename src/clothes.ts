import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Group,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const LEG = 0.27;
export const ARM = 0.21;

/** The joints that clothes hang on. Pairs are left, right. The runner looks toward -z, so the back is at +z. */
export interface Joints {
  hips: Group;
  torso: Group;
  head: Group;
  thighs: readonly Group[];
  shins: readonly Group[];
  arms: readonly Group[];
  forearms: readonly Group[];
}

type Place = Partial<Record<"x" | "y" | "z" | "rx" | "rz" | "sx" | "sy" | "sz", number>>;

/** Sews pieces onto joints and can take them all off again. */
export class Fitting {
  private pieces: Mesh[] = [];

  constructor(readonly joints: Joints) {}

  add(joint: Group, geometry: BufferGeometry, color: string, { x = 0, y = 0, z = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1 }: Place = {}): void {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.85 }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, 0, rz);
    mesh.scale.set(sx, sy, sz);
    joint.add(mesh);
    this.pieces.push(mesh);
  }

  remove(): void {
    for (const mesh of this.pieces) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
    }
    this.pieces = [];
  }
}

type Cut = (fit: Fitting, color: string) => void;

const SANTA_RED = "#cf1f33";
const FUR = "#fffaf0";
const LEATHER = "#1f1d26";
const LUCKY_RED = "#c8102e";
const GOLD = "#f5b81c";
const INK = "#1f1d26";

const bone = (radius: number, length: number) => new CapsuleGeometry(radius, length, 6, 12);

const sleeves: Cut = (fit, color) => {
  for (const joint of [...fit.joints.arms, ...fit.joints.forearms]) fit.add(joint, bone(0.055, ARM), color, { y: -ARM / 2 });
};
const shirt: Cut = (fit, color) => {
  fit.add(fit.joints.torso, new CapsuleGeometry(0.15, 0.2, 6, 16), color, { y: 0.2 });
  sleeves(fit, color);
};
const trousers: Cut = (fit, color) => {
  fit.add(fit.joints.hips, new CapsuleGeometry(0.13, 0.06, 6, 14), color);
  for (const thigh of fit.joints.thighs) fit.add(thigh, bone(0.075, LEG), color, { y: -LEG / 2 });
  // A bit shorter, or they would stick out under the soles.
  for (const shin of fit.joints.shins) fit.add(shin, bone(0.075, LEG - 0.03), color, { y: -LEG / 2 + 0.015 });
};
const shoes: Cut = (fit, color) => {
  for (const shin of fit.joints.shins) fit.add(shin, new RoundedBoxGeometry(0.13, 0.1, 0.25, 2, 0.04), color, { y: -LEG - 0.02, z: -0.05 });
};
/** A ring of fur around a joint. */
const trim = (fit: Fitting, joint: Group, radius: number, y: number, place: Place = {}) =>
  fit.add(joint, new TorusGeometry(radius, 0.03, 8, 20), FUR, { y, rx: Math.PI / 2, ...place });

/** How to make every item of the wardrobe, by its id. */
export const CUTS: Record<string, Cut> = {
  none: () => {},
  "santa-hat": (fit) => {
    const { head } = fit.joints;
    trim(fit, head, 0.178, 0.185, { rx: Math.PI / 2 + 0.2, sz: 1.35 });
    // Over the hair, which is wider than the cone at the back.
    fit.add(head, new SphereGeometry(0.187, 20, 12, 0, Math.PI * 2, 0, 1.35), SANTA_RED, { y: 0.13, rx: 0.3 });
    fit.add(head, new ConeGeometry(0.2, 0.29, 20), SANTA_RED, { y: 0.31, z: 0.02, rx: 0.2 });
    // The tip hangs over to the side, where it shows from behind.
    fit.add(head, new SphereGeometry(0.052, 12, 10), SANTA_RED, { y: 0.41, z: 0.035 });
    fit.add(head, new ConeGeometry(0.052, 0.2, 12), SANTA_RED, { x: 0.085, y: 0.385, z: 0.05, rz: -1.95 });
    fit.add(head, new SphereGeometry(0.055, 14, 10), FUR, { x: 0.18, y: 0.34, z: 0.055 });
  },
  hoodie: shirt,
  "santa-coat": (fit) => {
    const { torso, forearms } = fit.joints;
    shirt(fit, SANTA_RED);
    fit.add(torso, new CylinderGeometry(0.155, 0.185, 0.13, 18), SANTA_RED, { y: 0.03 });
    trim(fit, torso, 0.18, -0.03, { sz: 1.3 });
    trim(fit, torso, 0.1, 0.38, { sz: 1.2 });
    fit.add(torso, new CylinderGeometry(0.161, 0.163, 0.05, 18), LEATHER, { y: 0.11 });
    for (const forearm of forearms) trim(fit, forearm, 0.05, -ARM + 0.01);
  },
  joggers: trousers,
  "santa-pants": (fit) => trousers(fit, SANTA_RED),
  "lantern-pants": (fit) => {
    trousers(fit, INK);
    for (const shin of fit.joints.shins) {
      // Wide below the knee and gathered at the ankle.
      fit.add(shin, new SphereGeometry(0.1, 16, 12), INK, { y: -LEG / 2, sy: 1.25 });
      fit.add(shin, new TorusGeometry(0.076, 0.018, 8, 18), GOLD, { y: -LEG + 0.04, rx: Math.PI / 2 });
    }
  },
  sneakers: shoes,
  "kungfu-shoes": (fit) => {
    for (const shin of fit.joints.shins) {
      fit.add(shin, new RoundedBoxGeometry(0.125, 0.075, 0.245, 2, 0.035), INK, { y: -LEG - 0.008, z: -0.05 });
      fit.add(shin, new BoxGeometry(0.128, 0.028, 0.235), FUR, { y: -LEG - 0.056, z: -0.05 });
    }
  },
  "santa-boots": (fit) => {
    shoes(fit, LEATHER);
    for (const shin of fit.joints.shins) {
      fit.add(shin, new CylinderGeometry(0.088, 0.08, 0.16, 14), LEATHER, { y: -LEG + 0.06 });
      trim(fit, shin, 0.078, -LEG + 0.14);
    }
  },
  "lion-head": (fit) => {
    const { head } = fit.joints;
    // Big and round over the whole head, with the face of the lion to the front (-z).
    fit.add(head, new SphereGeometry(0.205, 22, 14, 0, Math.PI * 2, 0, 1.75), LUCKY_RED, { y: 0.14, rx: 0.25 });
    fit.add(head, new TorusGeometry(0.197, 0.03, 8, 24), GOLD, { y: 0.135, rx: Math.PI / 2 + 0.25 });
    fit.add(head, new ConeGeometry(0.05, 0.13, 10), GOLD, { y: 0.39, z: -0.02, rx: -0.15 });
    fit.add(head, new SphereGeometry(0.04, 12, 10), FUR, { y: 0.35, z: 0.09 });
    for (const side of [-1, 1]) {
      fit.add(head, new SphereGeometry(0.075, 14, 10), LUCKY_RED, { x: side * 0.2, y: 0.26, sz: 0.5 });
      fit.add(head, new SphereGeometry(0.045, 12, 10), GOLD, { x: side * 0.2, y: 0.26, sz: 0.9 });
      fit.add(head, new SphereGeometry(0.058, 12, 10), FUR, { x: side * 0.08, y: 0.25, z: -0.17 });
      fit.add(head, new SphereGeometry(0.028, 10, 8), INK, { x: side * 0.08, y: 0.25, z: -0.222 });
    }
    // The mane, seen from behind in a run.
    for (const x of [-0.13, -0.065, 0, 0.065, 0.13]) {
      fit.add(head, new SphereGeometry(0.045, 10, 8), FUR, { x, y: 0.085, z: 0.17 - x * x * 2 });
    }
  },
  "tang-jacket": (fit) => {
    const { torso, forearms } = fit.joints;
    shirt(fit, LUCKY_RED);
    fit.add(torso, new CylinderGeometry(0.153, 0.168, 0.1, 18), LUCKY_RED, { y: 0.04 });
    fit.add(torso, new TorusGeometry(0.165, 0.016, 8, 24), GOLD, { y: -0.01, rx: Math.PI / 2 });
    fit.add(torso, new TorusGeometry(0.092, 0.022, 8, 20), GOLD, { y: 0.385, rx: Math.PI / 2 });
    // The knotted buttons down the front.
    for (const y of [0.31, 0.22, 0.13]) fit.add(torso, new BoxGeometry(0.11, 0.022, 0.02), GOLD, { y, z: -0.152 });
    for (const forearm of forearms) fit.add(forearm, new TorusGeometry(0.056, 0.017, 8, 16), GOLD, { y: -ARM + 0.02, rx: Math.PI / 2 });
  },
  backpack: (fit, color) => fit.add(fit.joints.torso, new RoundedBoxGeometry(0.23, 0.29, 0.13, 2, 0.04), color, { y: 0.22, z: 0.18 }),
  "gift-sack": (fit) => {
    const { torso } = fit.joints;
    const cloth = "#b98a55";
    fit.add(torso, new SphereGeometry(0.19, 18, 14), cloth, { y: 0.17, z: 0.19, sy: 0.95, sz: 0.72 });
    fit.add(torso, new CylinderGeometry(0.13, 0.13, 0.1, 16, 1, true), cloth, { y: 0.34, z: 0.19, sz: 0.72 });
    fit.add(torso, new TorusGeometry(0.128, 0.018, 8, 20), "#8a5f34", { y: 0.31, z: 0.19, rx: Math.PI / 2, sy: 0.72 });
    // What sticks out at the top.
    fit.add(torso, new BoxGeometry(0.12, 0.12, 0.1), "#2f9e5b", { x: -0.045, y: 0.4, z: 0.19, rz: 0.2 });
    fit.add(torso, new BoxGeometry(0.03, 0.125, 0.105), "#ffd23f", { x: -0.045, y: 0.4, z: 0.19, rz: 0.2 });
    fit.add(torso, new BoxGeometry(0.09, 0.1, 0.08), "#2f86dc", { x: 0.06, y: 0.39, z: 0.2, rz: -0.25 });
    fit.add(torso, new BoxGeometry(0.095, 0.025, 0.085), FUR, { x: 0.06, y: 0.39, z: 0.2, rz: -0.25 });
  },
  "red-envelope": (fit) => {
    const { torso } = fit.joints;
    fit.add(torso, new RoundedBoxGeometry(0.27, 0.37, 0.07, 2, 0.02), GOLD, { y: 0.23, z: 0.17 });
    fit.add(torso, new RoundedBoxGeometry(0.23, 0.33, 0.08, 2, 0.015), LUCKY_RED, { y: 0.23, z: 0.175 });
    // The flap and the round seal on it.
    fit.add(torso, new BoxGeometry(0.23, 0.018, 0.01), GOLD, { y: 0.31, z: 0.218 });
    fit.add(torso, new CylinderGeometry(0.052, 0.052, 0.015, 20), GOLD, { y: 0.27, z: 0.22, rx: Math.PI / 2 });
    fit.add(torso, new BoxGeometry(0.035, 0.035, 0.005), LUCKY_RED, { y: 0.27, z: 0.23, rz: Math.PI / 4 });
  },
  skin: (fit, color) => {
    fit.add(fit.joints.head, new SphereGeometry(0.16, 20, 16), color, { y: 0.13 });
    for (const forearm of fit.joints.forearms) fit.add(forearm, new SphereGeometry(0.062, 12, 10), color, { y: -ARM - 0.05 });
  },
  short: (fit, color) => fit.add(fit.joints.head, new SphereGeometry(0.176, 20, 16, 0, Math.PI * 2, 0, 1.75), color, { y: 0.13, rx: 0.45 }),
};
