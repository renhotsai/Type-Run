import { JUMP_WINDOW_MS, type Game, type MoveResult } from "./game";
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
  /** Inner element, so hop / fall animations don't fight the position transform. */
  private body: HTMLElement;
  private highlighted: HTMLElement[] = [];

  constructor(
    private game: Game,
    private viewport: HTMLElement,
    private track: HTMLElement,
    private lockBadge: HTMLElement,
  ) {
    const { map } = game;
    track.replaceChildren(); // the previous run's map
    viewport.style.setProperty("--tile", `${TILE}px`);
    viewport.style.setProperty("--jump-window", `${JUMP_WINDOW_MS}ms`);
    viewport.style.width = `${map.width * STEP - GAP + 2 * GAP}px`;
    viewport.style.height = `${VISIBLE_ROWS * STEP}px`;
    track.style.height = `${map.length * STEP}px`;

    for (const tile of map.tiles) {
      const el = document.createElement("div");
      el.className = `tile ${tile.type}`;
      if (tile.obstacle) el.classList.add(tile.obstacle.type);
      if (tile.y === map.finish.y && isWalkable(tile)) el.classList.add("finish-line");
      el.style.transform = this.tileTransform(tile.x, tile.y);
      el.innerHTML = `<span class="letter">${tile.letter}</span><span class="dir"></span>`;
      if (tile.obstacle?.action === "jump") el.insertAdjacentHTML("beforeend", `<span class="taps">×2</span>`);
      track.appendChild(el);
      this.tiles.set(tile.id, el);
    }

    this.player = document.createElement("div");
    this.player.className = "player";
    this.body = document.createElement("div");
    this.body.className = "player-body";
    this.player.appendChild(this.body);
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
      el.classList.remove("target", "current", "armed", "jump-fail");
      this.setTaps(el, 2);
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
      if (t === this.game.pendingJump) {
        el.classList.add("armed");
        this.setTaps(el, 1);
      }
    }
    this.syncLock();

    if (instant) {
      this.body.classList.remove("hop", "fall");
      void this.viewport.offsetHeight; // flush so transitions resume next frame
      this.viewport.classList.remove("instant");
    }
  }

  /** Taps still needed, shown on jump tiles. */
  private setTaps(el: HTMLElement, n: number): void {
    const taps = el.querySelector(".taps");
    if (taps) taps.textContent = `×${n}`;
  }

  /** Dim the board and count down while the keyboard is locked. Called every frame. */
  syncLock(): void {
    const ms = this.game.lockRemainingMs;
    this.viewport.classList.toggle("locked", ms > 0);
    this.lockBadge.hidden = ms <= 0;
    if (ms > 0) this.lockBadge.textContent = `鎖定 ${(ms / 1000).toFixed(1)}`;
  }

  feedback(result: MoveResult): void {
    // Set before anything flushes styles, so the slide past the barrier keeps pace with the hop.
    this.player.classList.toggle("jumping", result.kind === "move" && result.jumped);
    if (result.kind === "miss") {
      restartAnimation(this.viewport, "miss");
    } else if (result.kind === "move") {
      const el = this.tiles.get(`${this.game.player.x},${this.game.player.y}`)!;
      restartAnimation(el, "hit");
      if (result.jumped) this.animateBody("hop");
    } else if (result.kind === "fall") {
      const { x, y } = this.game.player;
      this.body.style.setProperty("--dx", `${(result.tile.x - x) * STEP}px`);
      this.body.style.setProperty("--dy", `${(y - result.tile.y) * STEP}px`);
      this.animateBody("fall");
    } else if (result.kind === "jump-fail") {
      restartAnimation(this.tiles.get(result.tile.id)!, "jump-fail");
    }
  }

  private animateBody(cls: "hop" | "fall"): void {
    this.body.classList.remove("hop", "fall");
    restartAnimation(this.body, cls);
  }
}

function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
