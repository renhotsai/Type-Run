import type { Game, MoveResult } from "./game";
import { isBarrier } from "./map";
import { MAP_WIDTH, type Direction, type FloorTile, type SpecialAction } from "./types";

const TILE = 72;
const GAP = 8;
const STEP = TILE + GAP;
const VISIBLE_ROWS = 9;
/** Player's row sits this many rows above the bottom edge of the viewport. */
const PLAYER_ROW_OFFSET = 2;

/** How the player's body moves past each kind of obstacle. */
const BODY_ANIMATION: Partial<Record<SpecialAction, BodyAnimation>> = { jump: "hop", slide: "slide", climb: "climb" };
const BODY_ANIMATIONS = ["hop", "slide", "climb", "fall"] as const;
type BodyAnimation = (typeof BODY_ANIMATIONS)[number];

interface DrawnTile {
  tile: FloorTile;
  el: HTMLElement;
  type: string;
  letter: string;
}

/** The key to press, written on the obstacles that have no letter. */
const KEY_NAMES: Record<string, string> = { " ": "Space", ",": "Comma ,", ".": "Period ." };

const ARROW: Record<Direction, string> = { left: "←", forward: "↑", right: "→" };
/** For steps that also go a row forward. */
const ARROW_AHEAD: Record<Direction, string> = { left: "↖", forward: "↑", right: "↗" };

/**
 * DOM renderer. It only reads game state and never blocks input: moves are
 * shown with CSS transitions that are simply retargeted if the next move
 * arrives before the previous animation ends.
 */
export class Renderer {
  private tiles = new Map<string, DrawnTile>();
  /**
   * One element, and one layer, per row. When all tiles shared the track's layer,
   * dropping the row behind moved that layer's edge and Safari flashed on every key.
   */
  private rows = new Map<number, HTMLElement>();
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
    track.replaceChildren(); // the previous run's map
    viewport.classList.remove("miss"); // or its flash plays again when the run appears
    viewport.style.setProperty("--tile", `${TILE}px`);
    viewport.style.setProperty("--jump-window", `${game.course.jumpWindowMs}ms`);
    viewport.style.width = `${MAP_WIDTH * STEP - GAP + 2 * GAP}px`;
    viewport.style.height = `${VISIBLE_ROWS * STEP}px`;

    this.player = document.createElement("div");
    this.player.className = "player";
    this.body = document.createElement("div");
    this.body.className = "player-body";
    this.player.appendChild(this.body);
    track.appendChild(this.player);
    this.sync(true);
  }

  /** y grows forward = upward on screen; row 0 is the bottom row before the camera moves. */
  private rowTop(y: number): number {
    return (VISIBLE_ROWS - 1 - y) * STEP;
  }

  private rowFor(y: number): HTMLElement {
    let row = this.rows.get(y);
    if (!row) {
      row = document.createElement("div");
      row.className = "row";
      // Half a gap above and below the tiles, for the rings around them.
      row.style.height = `${STEP}px`;
      row.style.transform = `translateY(${this.rowTop(y) - GAP / 2}px)`;
      this.track.insertBefore(row, this.player);
      this.rows.set(y, row);
    }
    return row;
  }

  /** Match the drawn tiles to the course, which can add, drop and relabel them as the run goes. */
  private syncTiles(): void {
    const current = new Set(this.game.course.tiles);
    for (const [id, drawn] of this.tiles) {
      if (current.has(drawn.tile)) continue;
      drawn.el.remove();
      this.tiles.delete(id);
      const row = this.rows.get(drawn.tile.y)!;
      if (!row.childElementCount) {
        row.remove();
        this.rows.delete(drawn.tile.y);
      }
    }
    for (const tile of current) {
      const drawn = this.tiles.get(tile.id) ?? this.addTile(tile);
      if (drawn.type !== tile.type) {
        drawn.el.classList.replace(drawn.type, tile.type);
        drawn.type = tile.type;
      }
      if (drawn.letter !== tile.letter) {
        drawn.el.querySelector(".letter")!.textContent = tile.letter;
        drawn.letter = tile.letter;
      }
    }
  }

  private addTile(tile: FloorTile): DrawnTile {
    const el = document.createElement("div");
    el.className = `tile ${tile.type}`;
    if (tile.obstacle) el.classList.add(tile.obstacle.type);
    if (this.game.course.isFinishLine(tile)) el.classList.add("finish-line");
    el.style.transform = `translate(${GAP + tile.x * STEP}px, ${GAP / 2}px)`;
    el.innerHTML = `<span class="letter"></span><span class="dir"></span>`;
    if (isBarrier(tile)) {
      const second = this.game.course.jumpKey(tile);
      el.insertAdjacentHTML("beforeend", `<span class="taps">${second ? `+${second}` : "×2"}</span>`);
    }
    const keyName = KEY_NAMES[tile.letter];
    if (keyName) {
      const keycap = document.createElement("span");
      keycap.className = "keycap";
      keycap.textContent = keyName;
      el.append(keycap);
    }
    this.rowFor(tile.y).append(el);
    const drawn = { tile, el, type: tile.type, letter: "" };
    this.tiles.set(tile.id, drawn);
    return drawn;
  }

  /** Update everything from game state. `instant` skips transitions (reset). */
  sync(instant = false): void {
    const { player, course } = this.game;
    this.viewport.classList.toggle("instant", instant);
    this.syncTiles();

    this.player.style.transform = `translate(${GAP + player.x * STEP}px, ${this.rowTop(player.y)}px)`;

    // Camera: keep the player PLAYER_ROW_OFFSET rows above the bottom, clamped to the map.
    const bottomRow = Math.max(0, Math.min(player.y - PLAYER_ROW_OFFSET, course.rows - VISIBLE_ROWS));
    this.track.style.transform = `translateY(${bottomRow * STEP}px)`;

    for (const el of this.highlighted) {
      el.classList.remove("target", "current", "armed", "jump-fail");
      this.setTaps(el, 2);
      el.querySelector(".dir")!.textContent = "";
    }
    this.highlighted = [];
    const cur = this.tiles.get(`${player.x},${player.y}`)!.el;
    cur.classList.add("current");
    this.highlighted.push(cur);
    for (const t of this.game.getTargets()) {
      const el = this.tiles.get(t.tile.id)!.el;
      el.classList.add("target");
      el.querySelector(".dir")!.textContent = (t.tile.y > player.y ? ARROW_AHEAD : ARROW)[t.direction];
      this.highlighted.push(el);
      if (t === this.game.pendingJump) {
        el.classList.add("armed");
        this.setTaps(el, 1);
        if (this.game.course.jumpKey(t.tile)) {
          // The second key is on the tile behind.
          const landing = this.tiles.get(t.landing.id)!.el;
          landing.classList.add("target");
          this.highlighted.push(landing);
        }
      }
    }
    this.syncLock();

    if (instant) {
      this.body.classList.remove(...BODY_ANIMATIONS);
      void this.viewport.offsetHeight; // flush so transitions resume next frame
      this.viewport.classList.remove("instant");
    }
  }

  /** Taps still needed, shown on barriers that take their own letter twice. */
  private setTaps(el: HTMLElement, n: number): void {
    const taps = el.querySelector(".taps");
    if (taps?.textContent?.startsWith("×")) taps.textContent = `×${n}`;
  }

  /** Dim the board and count down while the keyboard is locked. Called every frame. */
  syncLock(): void {
    const ms = this.game.lockRemainingMs;
    // Only on a change: rewriting `hidden` makes the browser restyle the page every frame.
    if (this.lockBadge.hidden !== ms <= 0) {
      this.viewport.classList.toggle("locked", ms > 0);
      this.lockBadge.hidden = ms <= 0;
    }
    if (ms > 0) this.lockBadge.textContent = `Frozen ${(ms / 1000).toFixed(1)}`;
  }

  feedback(result: MoveResult): void {
    // Set before anything flushes styles, so player and camera both keep pace with the hop.
    this.viewport.classList.toggle("jumping", result.kind === "move" && result.action !== "none");
    if (result.kind === "miss") {
      restartAnimation(this.viewport, "miss");
    } else if (result.kind === "move") {
      const animation = BODY_ANIMATION[result.action];
      if (animation) this.animateBody(animation);
    } else if (result.kind === "fall") {
      const { x, y } = this.game.player;
      this.body.style.setProperty("--dx", `${(result.tile.x - x) * STEP}px`);
      this.body.style.setProperty("--dy", `${(y - result.tile.y) * STEP}px`);
      this.animateBody(result.kind);
    } else if (result.kind === "jump-fail") {
      restartAnimation(this.tiles.get(result.tile.id)!.el, "jump-fail");
    }
  }

  private animateBody(cls: BodyAnimation): void {
    this.body.classList.remove(...BODY_ANIMATIONS);
    restartAnimation(this.body, cls);
  }
}

export function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
