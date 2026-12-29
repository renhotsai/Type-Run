import {
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
} from "three";
import { mulberry32 } from "./generator";
import { Dust } from "./dust";
import { Labels } from "./labels";
import { Runner } from "./runner";
import { COLORS, box, build, cone, post, softBox, type Part } from "./shapes";
import { playEffect } from "./sound";

const BLOCK_LENGTH = 26;
const BLOCKS = 4;
const HAZE = "#f3d3b4";

const FOV = 56;

/** Where the camera is and what it looks at, from the runner. */
export interface Shot {
  height: number;
  back: number;
  /** The point it looks at. */
  ahead: number;
  up: number;
  /** In a narrower window the view opens up, so the lanes and the edges of the roof still fit. */
  minAspect: number;
  /** How much of the right side of the window is covered, in pixels: the picture is centered on the rest. */
  aside?: () => number;
}
export const RUN_SHOT: Shot = { height: 4.9, back: 4.3, ahead: 3.9, up: 0, minAspect: 1.05 };

const HOP_SECONDS = 0.45;

/**
 * The city, the light and the camera. There is one for the whole visit, since
 * browsers allow few WebGL contexts; each run puts its own course on it.
 */
export class Stage {
  readonly scene = new Scene();
  readonly runner = new Runner();
  readonly dust = new Dust();
  readonly labels: Labels;
  /** Shared by everything with colors in its geometry. */
  readonly painted = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  /** For what is already behind the runner, or it would cover the letters to type next. */
  readonly faded = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, transparent: true, opacity: 0.22, depthWrite: false });
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderer;
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 90);
  private sun = new DirectionalLight("#ffe2b0", 3.2);
  private city: Mesh[];
  private eye = { x: 0, z: 0 };
  private shot = RUN_SHOT;
  private rush = 0;
  /** Resizing clears the picture, so it waits for the next one to be drawn. */
  private resized = true;
  private sharpness = 2;
  /** Seconds per frame, averaged. */
  private pace = 1 / 60;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");

  /** Seconds into a jump on the spot. */
  private hopping = Infinity;

  /** Throws when the browser has no WebGL. */
  constructor(private host: HTMLElement) {
    this.gl = new WebGLRenderer({ antialias: true });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    this.canvas = this.gl.domElement;
    this.labels = new Labels(Math.min(8, this.gl.capabilities.getMaxAnisotropy()));

    this.scene.background = sky();
    this.scene.fog = new Fog(HAZE, 15, 48);
    this.scene.add(new HemisphereLight("#dcecff", "#b98f86", 2.1), this.sun, this.sun.target, this.runner.root, this.dust.root);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 15, bottom: -13, far: 45 });
    this.sun.shadow.normalBias = 0.03;
    this.runner.root.scale.setScalar(0.78);

    const rng = mulberry32(6);
    const blocks = Array.from({ length: BLOCKS }, () => cityBlock(rng));
    this.city = blocks.map((geometry) => {
      const mesh = new Mesh(geometry, this.painted);
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      return mesh;
    });

    host.prepend(this.canvas);
    new ResizeObserver(() => (this.resized = true)).observe(host);
  }

  /** The visitor asked for less motion. */
  get calm(): boolean {
    return this.reduced.matches;
  }

  /**
   * Fewer pixels when the computer can't keep up: a sharp picture is worth less
   * than one that follows the typing.
   */
  private watchPace(dt: number): void {
    if (dt > 1) return; // the tab was away
    // Slowly, so a short hiccup doesn't count.
    this.pace += (Math.min(dt, 0.05) - this.pace) * 0.02;
    if (this.pace < 1 / 42 || this.sharpness <= 1) return;
    this.sharpness = Math.max(1, this.sharpness - 0.5);
    this.pace = 1 / 60;
    this.resized = true;
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.resized = false;
    this.gl.setPixelRatio(Math.min(devicePixelRatio, this.sharpness));
    this.gl.setSize(width, height, false);
    this.camera.aspect = width / height;
  }

  /** Put the camera behind a runner who hasn't started yet. */
  cut(x: number, z: number): void {
    this.eye = { x: x * 0.4, z };
    this.rush = 0;
  }

  follow(x: number, z: number, speed: number, dt: number): void {
    // Close behind going forward, so stops in a climb are soft, and slower to the side.
    this.eye.z += (z - this.eye.z) * (1 - Math.exp(-16 * dt));
    this.eye.x += (x * 0.4 - this.eye.x) * (1 - Math.exp(-7 * dt));
    this.rush += (Math.min(1, speed / 14) - this.rush) * (1 - Math.exp(-4 * dt));
  }

  render(dt: number): void {
    this.watchPace(dt);
    if (this.resized) this.resize();
    this.aim();
    this.moveHop(dt);
    const { x, z } = this.eye;
    const { height, back, ahead, up } = this.shot;
    this.camera.position.set(x, height, z + back);
    this.camera.lookAt(x, up, z - ahead);
    // Whole steps, or the edges of all shadows would crawl.
    const step = Math.round(z);
    this.sun.position.set(-9, 13, step + 3);
    this.sun.target.position.set(0, 0, step - 6);
    // Blocks that are behind move to the front.
    const first = Math.floor((-z - 8) / BLOCK_LENGTH);
    this.city.forEach((block, i) => {
      const n = first + ((((i - first) % BLOCKS) + BLOCKS) % BLOCKS);
      block.position.z = -n * BLOCK_LENGTH;
    });
    this.gl.render(this.scene, this.camera);
  }

  /** The runner jumps on the spot, for whoever taps the notice on a phone. False while still in the air. */
  hop(): boolean {
    if (this.hopping < HOP_SECONDS) return false;
    this.hopping = 0;
    return true;
  }

  /** On top of where the view has put the runner in this frame. */
  private moveHop(dt: number): void {
    if (this.hopping >= HOP_SECONDS) return;
    this.hopping += Math.min(dt, 0.05);
    const t = Math.min(1, this.hopping / HOP_SECONDS);
    const { position } = this.runner.root;
    position.y += 0.55 * 4 * t * (1 - t);
    if (t < 1) return;
    this.dust.burst(position.x, position.z);
    playEffect("land");
  }

  /** The view opens up a little at speed, and enough to fit the roof in a narrow window. */
  private aim(): void {
    const { aspect } = this.camera;
    // Behind the keyboard notice of a phone it is only scenery, so it may be cut off there.
    const most = document.documentElement.classList.contains("keyboard-locked") ? 2 : Infinity;
    const narrow = Math.min(most, Math.max(1, this.shot.minAspect / aspect));
    const wide = Math.tan(((FOV + (this.calm ? 0 : 5 * this.rush)) * Math.PI) / 360) * narrow;
    this.camera.fov = (Math.atan(wide) * 360) / Math.PI;
    const { clientWidth: width, clientHeight: height } = this.host;
    if (this.shot.aside && width && height) this.camera.setViewOffset(width, height, this.shot.aside() / 2, 0, width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Where a point of the scene is in the picture that was drawn last, in pixels. */
  locate(x: number, y: number, z: number): { x: number; y: number } {
    const at = new Vector3(x, y, z).project(this.camera);
    return { x: ((at.x + 1) / 2) * this.host.clientWidth, y: ((1 - at.y) / 2) * this.host.clientHeight };
  }

  /** A group for what one run or menu puts in the city, in place of the last one's. */
  course(shot: Shot): Group {
    this.shot = shot;
    this.scene.getObjectByName("course")?.removeFromParent();
    const group = new Group();
    group.name = "course";
    this.scene.add(group);
    return group;
  }
}

function sky(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const fill = ctx.createLinearGradient(0, 0, 0, 256);
  fill.addColorStop(0, "#ffe1b8");
  fill.addColorStop(0.25, HAZE);
  fill.addColorStop(1, `#${new Color(HAZE).lerp(new Color("#c08a80"), 0.5).getHexString()}`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 2, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A stretch of houses on both sides, from z = 0 to -BLOCK_LENGTH. */
function cityBlock(rng: () => number): BufferGeometry {
  const parts: Part[] = [];
  const HOUSES = 5;
  const depth = BLOCK_LENGTH / HOUSES;
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rng() * items.length)];
  for (const side of [-1, 1]) {
    for (let i = 0; i < HOUSES; i++) {
      const z = -(i + 0.5) * depth;
      // Low next to the course, so the view stays open, and high behind.
      for (const [distance, low, high] of [[5.3, -4, -1.4], [9.9, 0, 5], [14.6, 3, 11]] as const) {
        const top = low + rng() * (high - low);
        const x = side * distance;
        parts.push(box(4, top + 16, depth - 0.5, pick(COLORS.walls), x, (top - 16) / 2, z));
        const lit = rng();
        for (let floor = 0; floor < 5; floor++) {
          for (const dz of [-1.5, 0, 1.5]) {
            parts.push(box(0.06, 0.62, 0.6, rng() < 0.2 + lit * 0.4 ? "#ffe9a8" : "#4b5a80", x - side * 2, top - 0.9 - floor * 1.2, z + dz));
          }
        }
        const extra = rng();
        const ex = x + rng() - 0.5;
        const ez = z + rng() * 2 - 1;
        if (extra < 0.45) parts.push(softBox(1, 0.7, 1, "#efe8dd", ex, top + 0.35, ez));
        else if (extra < 0.7) {
          parts.push(post(0.6, 1.1, "#a5664a", ex, top + 0.85, ez), cone(0.74, 0.5, "#7a4a38", ex, top + 1.65, ez));
        }
      }
    }
  }
  return build(parts);
}
