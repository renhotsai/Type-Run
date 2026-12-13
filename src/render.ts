import type { Game, MoveResult } from "./game";
import { isWalkable } from "./map";
import type { Direction } from "./types";

const TILE = 72;
const GAP = 8;
const STEP = TILE + GAP;
const VISIBLE_ROWS = 9;
/** Player's row sits this many rows above the bottom edge of the viewport. */
const PLAYER_ROW_OFFSET = 2;

const ARROW: Record<Direction, string> = { left: "←", forward: "↑", right: "→" };

/**
 * DOM renderer. It only reads game state and never blocks input: moves are
 * shown with CSS transitions that are simply retargeted if the next move
 * arrives before the previous animation ends.
 */
export class Renderer {
  private tiles = new Map<string, HTMLElement>();
  private player: HTMLElement;
  private highlighted: HTMLElement[] = [];

  constructor(
    private game: Game,
    private viewport: HTMLElement,
    private track: HTMLElement,
  ) {
    const { map } = game;
    viewport.style.setProperty("--tile", `${TILE}px`);
    viewport.style.width = `${map.width * STEP - GAP + 2 * GAP}px`;
    viewport.style.height = `${VISIBLE_ROWS * STEP}px`;
    track.style.height = `${map.length * STEP}px`;

    for (const tile of map.tiles) {
      const el = document.createElement("div");
      el.className = `tile ${tile.type}`;
      if (tile.y === map.finish.y && isWalkable(tile)) el.classList.add("finish-line");
      el.style.transform = this.tileTransform(tile.x, tile.y);
      el.innerHTML = `<span class="letter">${tile.letter}</span><span class="dir"></span>`;
      track.appendChild(el);
      this.tiles.set(tile.id, el);
    }

    this.player = document.createElement("div");
    this.player.className = "player";
    track.appendChild(this.player);
    this.sync(true);
  }

  private tileTransform(x: number, y: number): string {
    // y grows forward = upward on screen.
    return `translate(${GAP + x * STEP}px, ${(this.game.map.length - 1 - y) * STEP}px)`;
  }

  /** Update everything from game state. `instant` skips transitions (reset). */
  sync(instant = false): void {
    const { player, map } = this.game;
    this.viewport.classList.toggle("instant", instant);

    this.player.style.transform = this.tileTransform(player.x, player.y);

    // Camera: keep the player PLAYER_ROW_OFFSET rows above the bottom, clamped to the map.
    const bottomRow = Math.max(0, Math.min(player.y - PLAYER_ROW_OFFSET, map.length - VISIBLE_ROWS));
    const offset = (map.length - VISIBLE_ROWS - bottomRow) * STEP;
    this.track.style.transform = `translateY(${-Math.max(0, offset)}px)`;

    for (const el of this.highlighted) {
      el.classList.remove("target", "current");
      el.querySelector(".dir")!.textContent = "";
    }
    this.highlighted = [];
    const cur = this.tiles.get(`${player.x},${player.y}`)!;
    cur.classList.add("current");
    this.highlighted.push(cur);
    for (const t of this.game.getTargets()) {
      const el = this.tiles.get(t.tile.id)!;
      el.classList.add("target");
      el.querySelector(".dir")!.textContent = ARROW[t.direction];
      this.highlighted.push(el);
    }

    if (instant) {
      void this.viewport.offsetHeight; // flush so transitions resume next frame
      this.viewport.classList.remove("instant");
    }
  }

  feedback(result: MoveResult): void {
    if (result.kind === "miss") {
      restartAnimation(this.viewport, "miss");
    } else if (result.kind === "move") {
      const el = this.tiles.get(`${this.game.player.x},${this.game.player.y}`)!;
      restartAnimation(el, "hit");
    }
  }
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
