import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from "three";
import "@fontsource/rubik/latin-700.css";
import { COLORS } from "./shapes";

const FONT = "Rubik";
const WIDTH = 192;
const HEIGHT = 246;

/** How a floor tile looks: in reach, waiting for the second key of a jump, or neither. */
export type Mark = "idle" | "target" | "armed" | "here" | "finish";

interface FloorLabel {
  letter: string;
  mark: Mark;
  hole: boolean;
}

const LOOKS: Record<Mark, { fill: string; text: string }> = {
  idle: { fill: "rgb(255 255 255 / 0.13)", text: "#fff" },
  target: { fill: COLORS.target, text: COLORS.ink },
  armed: { fill: COLORS.armed, text: "#062a27" },
  here: { fill: "rgb(255 255 255 / 0.3)", text: "transparent" },
  finish: { fill: "rgb(126 231 135 / 0.55)", text: "#fff" },
};

/** Letters painted on the floor and signs on obstacles, each drawn once and shared. */
export class Labels {
  private cache = new Map<string, MeshBasicMaterial>();
  private redraws: Array<() => void> = [];

  constructor(private anisotropy: number) {
    // Whatever was drawn before the font arrived is drawn again.
    void document.fonts.load(`700 100px ${FONT}`).then(() => this.redraws.forEach((redraw) => redraw()));
  }

  floor(label: FloorLabel): MeshBasicMaterial {
    return this.get(JSON.stringify(label), WIDTH, HEIGHT, (ctx) => drawFloor(ctx, label));
  }

  /** The second key of a jump. On its own, or there would be a floor label for every pair of letters. */
  corner(text: string, mark: Mark): MeshBasicMaterial {
    const color = LOOKS[mark].text;
    return this.get(`corner ${text} ${color}`, 96, 64, (ctx) => write(ctx, text, 48, 32, 46, color));
  }

  sign(text: string, inReach: boolean): MeshBasicMaterial {
    return this.get(`sign ${text} ${inReach}`, 256, 92, (ctx) => {
      ctx.fillStyle = inReach ? COLORS.target : "#fff";
      ctx.beginPath();
      ctx.roundRect(0, 0, 256, 92, 40);
      ctx.fill();
      write(ctx, text, 128, 48, 50, inReach ? COLORS.ink : "#1d2b4f");
    });
  }

  private get(key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): MeshBasicMaterial {
    const cached = this.cache.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = this.anisotropy;
    const redraw = () => {
      ctx.clearRect(0, 0, width, height);
      draw(ctx);
      map.needsUpdate = true;
    };
    redraw();
    this.redraws.push(redraw);
    const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
    this.cache.set(key, material);
    return material;
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, { letter, mark, hole }: FloorLabel): void {
  const { fill, text } = LOOKS[mark];
  ctx.fillStyle = hole && mark === "idle" ? "#e6e9f2" : fill;
  ctx.beginPath();
  ctx.roundRect(6, 6, WIDTH - 12, HEIGHT - 12, hole ? 10 : 34);
  ctx.fill();
  if (hole) {
    ctx.fillStyle = COLORS.pit;
    ctx.fillRect(24, 28, WIDTH - 48, HEIGHT - 56);
  }
  const color = hole ? (mark === "target" ? COLORS.target : "#fff") : text;
  write(ctx, letter, WIDTH / 2, HEIGHT / 2 + 4, hole ? 104 : 146, color);
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${FONT}, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + size * 0.05);
}
