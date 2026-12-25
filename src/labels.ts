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

  /** A wide floor tile with the name of a key, such as Enter. */
  key(name: string, mark: Mark): MeshBasicMaterial {
    return this.get(`key ${name} ${mark}`, 455, HEIGHT, (ctx) => {
      ctx.fillStyle = LOOKS[mark].fill;
      ctx.beginPath();
      ctx.roundRect(6, 6, 443, HEIGHT - 12, 34);
      ctx.fill();
      write(ctx, name, 227.5, HEIGHT / 2 + 4, 132, LOOKS[mark].text);
    });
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

  /** A billboard with a name and a line or two about it. `width` and `height` are in the scene's units. */
  billboard(name: string, note: string, width: number, height: number, highlight = false): MeshBasicMaterial {
    const [w, h] = [Math.round(width * 320), Math.round(height * 320)];
    return this.get(`billboard ${name} ${note} ${w} ${highlight}`, w, h, (ctx) => {
      ctx.fillStyle = highlight ? COLORS.target : "#fff6e6";
      ctx.fillRect(0, 0, w, h);
      const room = w - 44;
      const most = w > 800 ? 140 : 92; // a board as wide as two
      const size = (text: string, largest: number) => {
        ctx.font = `700 ${largest}px ${FONT}, system-ui, sans-serif`;
        return Math.min(largest, (largest * room) / ctx.measureText(text).width);
      };
      const lines = split(name, size(name, most) < 66);
      const notes = split(note, size(note, 54) < 46);
      let big = Math.min(...lines.map((line) => size(line, lines.length > 1 ? 74 : most)));
      let small = Math.min(...notes.map((line) => size(line, 54)));
      const textHeight = lines.length * big * 1.08 + notes.length * small * 1.12;
      const fit = Math.min(1, (h - 24) / textHeight); // a low board with a short name
      big *= fit;
      small *= fit;
      const total = textHeight * fit + 12;
      let y = (h - total) / 2;
      for (const line of lines) write(ctx, line, w / 2, (y += big * 1.08) - big * 0.54, big, "#1d2b4f");
      y += 12;
      for (const line of notes) write(ctx, line, w / 2, (y += small * 1.12) - small * 0.56, small, highlight ? COLORS.ink : "#b4482f");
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
  if (hole) {
    // Only the letter: the hole itself is really there.
    write(ctx, letter, WIDTH / 2, HEIGHT / 2 + 4, 112, mark === "target" ? COLORS.target : "#fff");
    return;
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(6, 6, WIDTH - 12, HEIGHT - 12, 34);
  ctx.fill();
  write(ctx, letter, WIDTH / 2, HEIGHT / 2 + 4, 146, text);
}

/** In two lines of about the same length, when it needs them. */
function split(text: string, needed: boolean): string[] {
  const words = text.split(" ");
  if (!needed || words.length < 2) return [text];
  const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length));
  return cuts.reduce((best, cut) => (longest(cut) < longest(best) ? cut : best));
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px ${FONT}, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + size * 0.05);
}
