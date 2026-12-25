import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Object3D } from "three";
import { CRASH_LOCK_MS, type Game, type MoveResult } from "./game";
import { shaftMaterial } from "./hole";
import type { Mark } from "./labels";
import { isBarrier } from "./map";
import { Motion, type Spot, type Stunt } from "./motion";
import { PLATFORM_HEIGHT, PROPS, ROW, coolerGeometry, edges, holedRoofGeometry, roofGeometry, roofMaterials, shaftGeometry } from "./props";
import { balancing, dizzy, running, sidestep, standing } from "./runner";
import { COLORS, box, build, post } from "./shapes";
import { playEffect, playSteps } from "./sound";
import { RUN_SHOT, type Stage } from "./stage";
import { MAP_WIDTH, type FloorTile } from "./types";

/** Rows with pipes and platforms are shallow, so passing one is not much farther than a step. */
const SHALLOW_ROW = 1;

/** The key to press, written on the obstacles that have no letter. */
const KEY_NAMES: Record<string, string> = { " ": "Space", ",": "Comma ,", ".": "Period ." };

const labelGeometry = new PlaneGeometry(0.92, 0.92 * 1.28).rotateX(-Math.PI / 2);
const cornerGeometry = new PlaneGeometry(0.42, 0.36).rotateX(-Math.PI / 2).translate(-0.23, 0.02, -0.4);
const signGeometry = new PlaneGeometry(0.88, 0.316);
const timerGeometry = new PlaneGeometry(0.84, 0.1).rotateX(-Math.PI / 2).translate(0.42, 0, 0); // shrinks to the left
const timerMaterial = new MeshStandardMaterial({ color: "#fff", emissive: "#fff" });

const finishArch = build([
  ...[-1, 1].map((side) => post(0.08, 2.6, COLORS.trim, side * 2.57, 1.3, 0)),
  ...Array.from({ length: 24 }, (_, i) =>
    box(5.3 / 12, 0.24, 0.08, (i + Math.floor(i / 12)) % 2 ? "#ffffff" : "#1d2b4f", -2.65 + (5.3 / 12) * ((i % 12) + 0.5), 2.2 + 0.24 * Math.floor(i / 12), 0),
  ),
]);

/** Falling into a hole and climbing out, by the clock in seconds. Over before the keyboard unlocks. */
const HOLE = { over: 0.2, gone: 0.52, jump: 0.72, grab: 0.92, pull: 1.08, knee: 1.42, up: 1.6, back: 1.95 };
/** How deep the feet are when the hands hold on to the edge. */
const HANG_DEPTH = 1.02;
const BUMP_MS = 380;
/** Running into a pipe or wall and bouncing off it, before the runner gets dizzy. */
const CRASH_MS = 260;
/** When the feet are back on the roof, as part of the time a move takes. */
const LANDINGS: Partial<Record<Stunt, number>> = { climb: 0.9, leap: 0.72, jump: 0.7 };
/** The top rail of a hurdle: how high, and how far past the runner's usual place on its tile. */
const RAIL_HEIGHT = 0.48;
const TO_RAIL = 0.84;

interface DrawnTile {
  tile: FloorTile;
  label: Mesh | null;
  /** The second key of a hurdle. */
  corner: Mesh | null;
  /** The key written on an obstacle. */
  sign: Mesh | null;
  prop: Mesh | null;
}

/**
 * Shows a run from behind the runner. It only reads game state and never blocks
 * input: the runner is drawn on the way to where the game already is.
 */
export class Renderer {
  private tiles = new Map<string, DrawnTile>();
  private rows = new Map<number, { group: Group; roof: number; z: number; depth: number; props: Mesh[]; passed: boolean }>();
  private world: Group;
  private motion: Motion;
  private timer = new Mesh(timerGeometry, timerMaterial);
  private phase = 0;
  private lean = 0;
  private turn = 0;
  private stuntProgress = 0;
  private dustDue = 0;
  private fall: { at: number; x: number; z: number; grabbed: boolean } | null = null;
  private bump: { at: number; prop: Mesh | null } | null = null;
  /** `at` is when the runner got there, null while still on the way. */
  private crash: { at: number | null; intoWall: boolean } | null = null;
  /** To see whether the last key was wrong. */
  private errors = 0;
  /** What the badge says; undefined until it is first matched to the game. */
  private lock: "Dizzy" | "Frozen" | null | undefined;
  private jumpSince = 0;
  private last = performance.now();

  constructor(
    private game: Game,
    private stage: Stage,
    private viewport: HTMLElement,
    private lockBadge: HTMLElement,
  ) {
    viewport.classList.remove("miss"); // or its flash plays again when the run appears
    this.world = stage.course(RUN_SHOT);
    this.world.add(this.timer);
    const { x, y } = game.player;
    this.sync(); // lays the rows, which have the positions
    const start = this.spot(x, y);
    this.motion = new Motion(start);
    stage.cut(start.x, start.z);
    stage.dust.clear();
    stage.runner.take(standing(0), 1);
    stage.runner.seeStars(null);
  }

  /** Match the drawn tiles to the course, which can add, drop and relabel them as the run goes. */
  sync(): void {
    const { player, course, pendingJump } = this.game;
    const current = new Set(course.tiles);
    for (const [id, { tile }] of this.tiles) {
      if (!current.has(tile)) this.tiles.delete(id);
    }
    const oldest = course.tiles[0].y;
    for (const [y, { group }] of this.rows) {
      if (y >= oldest) continue;
      group.removeFromParent(); // geometry and materials are shared
      this.rows.delete(y);
    }
    for (let i = 0; i < course.tiles.length; i += MAP_WIDTH) {
      const row = course.tiles.slice(i, i + MAP_WIDTH);
      if (!this.rows.has(row[0].y)) this.addRow(row);
    }

    const targets = new Set(this.game.getTargets().map((t) => t.tile.id));
    // The second key can be on the tile behind.
    const second = pendingJump && course.jumpKey(pendingJump.tile) ? pendingJump.landing.id : null;
    for (const [id, drawn] of this.tiles) {
      const { tile, label, corner, sign } = drawn;
      const inReach = targets.has(id) || id === second;
      if (sign) {
        sign.material = this.stage.labels.sign(KEY_NAMES[tile.letter], inReach);
        sign.visible = tile.y > player.y; // or it would cover the runner passing by
      }
      if (!label) continue;
      let mark: Mark = inReach ? "target" : course.isFinishLine(tile) ? "finish" : "idle";
      if (tile === pendingJump?.tile) mark = "armed";
      if (tile.x === player.x && tile.y === player.y) mark = "here";
      if (corner) {
        const key = course.jumpKey(tile);
        corner.material = this.stage.labels.corner(key ? `+${key}` : mark === "armed" ? "×1" : "×2", mark);
      }
      label.material = this.stage.labels.floor({ letter: tile.letter, mark, hole: tile.type === "trap" });
    }

    this.timer.visible = !!pendingJump;
    if (pendingJump) {
      const { x, z } = this.spot(pendingJump.tile.x, pendingJump.tile.y);
      this.timer.position.set(x - 0.42, 0.04, z + 0.52);
    }
    this.syncLock();
  }

  private addRow(row: readonly FloorTile[]): void {
    const { y } = row[0];
    const group = new Group();
    // Another house starts behind every row that is an obstacle from side to side.
    const before = this.rows.get(y - 1);
    const crossing = (tiles: readonly FloorTile[]) => tiles.every((t) => t.letter in KEY_NAMES);
    const roof = before ? before.roof + (crossing(row) ? 1 : 0) : 0;
    const isGap = row.every((t) => t.obstacle?.type === "ditch");
    const depth = crossing(row) && !isGap ? SHALLOW_ROW : ROW;
    const z = before ? before.z - (before.depth + depth) / 2 : 0;
    group.position.z = z;
    this.rows.set(y, { group, roof, z, depth, props: [], passed: false });
    this.addFloor(row, group, roofMaterials[roof % roofMaterials.length], depth / ROW);
    for (const tile of row) this.addTile(tile, group);
    if (!isGap) {
      const edge = this.solid(edges);
      edge.scale.z = depth / ROW;
      group.add(edge);
    }
    if (row.some((t) => this.game.course.isFinishLine(t))) group.add(this.solid(finishArch));
    this.world.add(group);
  }

  /** One piece for tiles next to each other, or a thin line would show between them. */
  private addFloor(row: readonly FloorTile[], group: Group, material: MeshStandardMaterial, stretch: number): void {
    const open = (tile?: FloorTile) => !tile || tile.type === "gap" || tile.obstacle?.type === "ditch";
    const holed = (tile?: FloorTile) => tile?.type === "trap";
    for (let from = 0; from < row.length; from++) {
      if (holed(row[from])) {
        const roof = new Mesh(holedRoofGeometry, material);
        const inside = new Mesh(shaftGeometry, shaftMaterial);
        roof.position.x = inside.position.x = from - 2;
        roof.scale.x = inside.scale.x = (row[from].x + row[from].y) % 2 ? -1 : 1; // not all broken the same way
        roof.receiveShadow = true;
        group.add(roof, inside);
      }
      if (open(row[from]) || holed(row[from])) continue;
      let to = from;
      while (!open(row[to + 1]) && !holed(row[to + 1])) to++;
      const floor = new Mesh(roofGeometry, material);
      floor.scale.set(to - from + 1, 1, stretch);
      floor.position.x = (from + to) / 2 - 2;
      floor.receiveShadow = true;
      group.add(floor);
      from = to;
    }
  }

  private addTile(tile: FloorTile, row: Group): void {
    const group = new Group();
    group.position.x = tile.x - 2;
    row.add(group);
    const type = tile.obstacle?.type;

    let label: Mesh | null = null;
    let corner: Mesh | null = null;
    let sign: Mesh | null = null;
    if (tile.letter in KEY_NAMES) {
      sign = new Mesh(signGeometry);
      if (type === "ditch") {
        sign.rotation.x = -1.1;
        sign.position.set(0, -0.12, 0.2);
      } else {
        sign.rotation.x = -0.45;
        sign.position.set(0, type === "wall" ? 0.27 : 0.88, type === "wall" ? 0.58 : 0.17);
      }
      sign.renderOrder = 2;
      group.add(sign);
    } else if (tile.type !== "blocked" && tile.type !== "gap") {
      label = new Mesh(labelGeometry);
      label.position.y = 0.012;
      label.renderOrder = 1;
      group.add(label);
      if (isBarrier(tile)) {
        corner = new Mesh(cornerGeometry);
        corner.renderOrder = 2;
        group.add(corner);
      }
    }

    let prop: Mesh | null = null;
    const geometry = tile.type === "blocked" ? coolerGeometry : type && PROPS[type];
    if (geometry) {
      prop = this.solid(geometry);
      group.add(prop);
      this.rows.get(tile.y)!.props.push(prop);
    }
    this.tiles.set(tile.id, { tile, label, corner, sign, prop });
  }

  private solid(geometry: BufferGeometry): Mesh {
    const mesh = new Mesh(geometry, this.stage.painted);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** Dim the view and count down while the keyboard is locked. */
  private syncLock(): void {
    const ms = this.game.lockRemainingMs;
    const lock = ms <= 0 ? null : this.crash ? "Dizzy" : "Frozen";
    // Only on a change: rewriting `hidden` makes the browser restyle the page every frame.
    if (this.lock !== lock) {
      this.lock = lock;
      this.viewport.classList.toggle("locked", lock === "Frozen"); // a dizzy runner is worth seeing
      this.lockBadge.hidden = !lock;
    }
    if (lock) this.lockBadge.textContent = `${lock} ${(ms / 1000).toFixed(1)}`;
  }

  feedback(result: MoveResult): void {
    this.react(result);
    this.syncLock(); // says why the keyboard is locked
  }

  private react(result: MoveResult): void {
    const now = performance.now();
    const { game } = this;
    const errors = game.openMistakes + game.stats.falls + game.stats.crashes;
    if (errors > this.errors) restartAnimation(this.viewport, "miss");
    this.errors = errors;
    if (result.kind === "miss") {
      this.crash = null;
      this.setBump(game.choosesObstacle ? null : { at: now, prop: null }); // no stagger where nothing is hit
      playEffect("miss");
    } else if (result.kind === "move") {
      const { x, y } = this.game.player;
      // A run still climbing out of a hole just gets going.
      this.fall = this.crash = null;
      this.setBump(null);
      const overDitch = this.tiles.get(`${x},${y - 1}`)?.tile.obstacle?.type === "ditch";
      this.motion.go(this.spot(x, y), result.action === "jump" && overDitch ? "leap" : result.action);
    } else if (result.kind === "fall") {
      this.crash = null;
      this.fall = { at: now, grabbed: false, ...this.spot(result.tile.x, result.tile.y) };
      playEffect("fall");
    } else if (result.kind === "jump-start") {
      this.jumpSince = now;
      // The first key gets the runner onto the hurdle, the second over it.
      this.fall = this.crash = null;
      this.setBump(null);
      const { x, z } = this.spot(result.tile.x, result.tile.y);
      this.motion.go({ x, z: z - TO_RAIL }, "hop");
    } else if (result.kind === "crash") {
      const isWall = result.tile.obstacle?.type === "wall"; // too heavy to shake
      this.setBump({ at: now, prop: isWall ? null : (this.tiles.get(result.tile.id)?.prop ?? null) });
      this.fall = null;
      this.crash = { at: null, intoWall: result.reason === "obstacle" };
      playEffect("bump");
    }
  }

  private spot(x: number, y: number): Spot {
    return { x: x - 2, z: this.rows.get(y)!.z };
  }

  private setBump(bump: Renderer["bump"]): void {
    this.bump?.prop?.rotation.set(0, 0, 0); // it can still be shaking
    this.bump = bump;
  }

  /** Called every frame. */
  frame(now: number): void {
    const elapsed = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    const { motion, stage } = this;
    this.backFromHurdle();
    for (const action of motion.advance(dt)) {
      // A quick move can end before a frame shows its landing.
      if (!this.fall && this.stuntProgress < (LANDINGS[action] ?? 0)) this.land(motion.position.x, motion.position.z + 0.32);
      this.stuntProgress = 0;
    }
    stage.dust.update(dt);
    const { x, z } = motion.position;
    this.moveRunner(now, dt, x, z);
    this.fadePassed(z);
    stage.follow(x, z, motion.speed, dt);
    if (this.timer.visible) {
      this.timer.scale.x = Math.max(0.001, 1 - (now - this.jumpSince) / this.game.course.jumpWindowMs);
    }
    this.syncLock();
    stage.render(elapsed);
  }

  /** A jump can end without its second key: a wrong key, too late, or the end of the run. */
  private backFromHurdle(): void {
    if (this.game.pendingJump) return;
    const { x, z } = this.spot(this.game.player.x, this.game.player.y);
    const { target } = this.motion;
    if (target.x !== x || target.z !== z) this.motion.go({ x, z }, "tumble");
  }

  /** Whether this frame is the one where a stunt reaches the given moment. */
  private touchesDown(progress: number, moment: number): boolean {
    return progress >= moment && this.stuntProgress < moment;
  }

  private land(x: number, z: number): void {
    this.stage.dust.burst(x, z);
    playEffect("land");
  }

  /** Dust along the way, at the same rate on every screen. */
  private kickUp(x: number, z: number, dt: number, perSecond: number): void {
    this.dustDue += dt * perSecond;
    for (; this.dustDue >= 1; this.dustDue--) this.stage.dust.puff(x + (Math.random() - 0.5) * 0.3, z);
  }

  private fadePassed(z: number): void {
    for (const row of this.rows.values()) {
      const passed = row.z >= z + row.depth / 2 + 0.34;
      if (row.passed === passed) continue;
      row.passed = passed; // and back again after a failed jump
      for (const prop of row.props) prop.material = passed ? this.stage.faded : this.stage.painted;
    }
  }

  private moveRunner(now: number, dt: number, x: number, z: number): void {
    const { motion } = this;
    const { runner } = this.stage;
    const { root } = runner;
    let height = 0;
    let yaw = 0;
    let lean = 0;
    const back = 0.32; // stand at the near side of the tile, clear of the letter ahead
    root.position.set(x, 0, z + back);

    let stars: number | null = null;
    const passing = motion.passing;
    if (this.fall) {
      ({ height, yaw } = this.moveInHole(this.fall, now, dt, x, z + back));
    } else if (passing) {
      const p = passing.progress;
      const run = running(this.phase, 0.6);
      if (this.stuntProgress === 0 && p > 0 && passing.action !== "climb" && passing.action !== "tumble") playEffect(passing.action === "slide" ? "slide" : "jump");
      if (passing.action === "slide") {
        // Down on one side, along the roof under the pipe, and up again.
        runner.take(p < 0.14 ? run : p < 0.7 ? "slide" : p < 0.9 ? "rise" : run, dt, 18);
        if (p > 0.2 && p < 0.72) this.kickUp(x, z + back + 0.1, dt, 30);
      } else if (passing.action === "climb") {
        // Jump up and grab the edge, pull up, run across, jump down.
        const grab = 0.2 * smooth((p - 0.1) / 0.1);
        const pull = (PLATFORM_HEIGHT - 0.2) * smooth((p - 0.24) / 0.2);
        const off = Math.max(0, (p - 0.72) / 0.18);
        height = Math.max(0, (grab + pull) * (1 - off * off) + 0.5 * off * Math.max(0, 1 - off));
        runner.take(p < 0.08 ? run : p < 0.24 ? "reach" : p < 0.38 ? "pull" : p < 0.47 ? "vault" : p < 0.72 ? run : p < 0.88 ? "drop" : "land", dt, 20);
        if (this.touchesDown(p, 0.2)) playEffect("grab");
      } else if (passing.action === "leap") {
        // A long stride over the ditch; there is no room left on the other side for more than bent knees.
        const t = Math.min(1, p / 0.72);
        height = 0.75 * 4 * t * (1 - t);
        runner.take(p < 0.6 ? "leap" : p < 0.9 ? "land" : run, dt, 20);
      } else if (passing.action === "hop") {
        const t = Math.min(1, p / 0.85);
        height = RAIL_HEIGHT * t + 0.26 * 4 * t * (1 - t);
        runner.take(p < 0.6 ? "leap" : "land", dt, 20);
        if (this.touchesDown(p, 0.85)) playEffect("grab");
      } else if (passing.action === "tumble") {
        // Over backwards, flat on the back, and up on the feet again.
        const t = Math.min(1, p / 0.5);
        height = RAIL_HEIGHT * (1 - t * t) + 0.12 * 4 * t * (1 - t);
        runner.take(p < 0.72 ? "tumble" : "rise", dt, 14);
        if (this.touchesDown(p, 0.5)) this.land(x, z + back);
      } else {
        // Push off from the rail, knees up high, stretch out and land.
        const t = Math.min(1, p / 0.7);
        height = RAIL_HEIGHT * (1 - t) + 0.45 * 4 * t * (1 - t);
        runner.take(p < 0.4 ? "tuck" : p < 0.62 ? "drop" : p < 0.9 ? "land" : run, dt, 18);
        if (this.touchesDown(p, 0.03)) this.stage.dust.burst(x, z + back, RAIL_HEIGHT);
      }
      if (this.touchesDown(p, LANDINGS[passing.action] ?? Infinity)) this.land(x, z + back);
      this.stuntProgress = p;
      this.phase += motion.speed * dt * 3.1;
    } else if (motion.moving) {
      const sideways = motion.heading.x;
      const before = this.phase;
      this.phase += motion.speed * dt * 3.1;
      playSteps(before, this.phase);
      if (Math.abs(sideways) > 0.9) {
        runner.take(sidestep(this.phase, sideways), dt, 26);
        lean = -sideways * 0.35;
      } else {
        runner.take(running(this.phase, Math.min(1, motion.speed / 12)), dt, 26);
        yaw = -Math.atan2(sideways, -motion.heading.z) * 0.7;
        lean = -sideways * 0.2;
      }
    } else if (this.crash) {
      this.crash.at ??= now;
      const dazed = (now - this.crash.at) / 1000;
      const t = this.crash.intoWall ? (dazed * 1000) / CRASH_MS : 1;
      if (t < 1) {
        root.position.z -= 0.42 * Math.sin(Math.PI * t);
        runner.take(t < 0.5 ? running(this.phase, 1) : "dizzy", dt, 30);
      } else {
        runner.take(dizzy(dazed), dt, 16);
        lean = 0.24 * Math.sin(dazed * 9);
        stars = dazed;
      }
      if (dazed >= CRASH_LOCK_MS / 1000) this.crash = null;
    } else if (this.bump && now - this.bump.at < BUMP_MS) {
      const t = (now - this.bump.at) / BUMP_MS;
      root.position.z += 0.16 * Math.sin(Math.PI * t);
      runner.take("dizzy", dt);
    } else if (this.game.finished) {
      height = 0.16 * Math.abs(Math.sin(now / 170));
      runner.take("cheer", dt, 12);
    } else if (this.game.pendingJump) {
      // On the hurdle, waiting for the second key.
      height = RAIL_HEIGHT;
      lean = 0.16 * Math.sin(now / 70);
      runner.take(balancing(now / 1000), dt, 20);
    } else if (this.game.lockRemainingMs > 0) {
      runner.take("dizzy", dt, 8);
    } else {
      runner.take(standing(now / 1000), dt, 12);
    }

    const ease = 1 - Math.exp(-16 * dt);
    this.lean += (lean - this.lean) * ease;
    this.turn += (yaw - this.turn) * ease;
    root.position.y = height;
    root.rotation.set(0, this.turn, this.lean);
    runner.seeStars(stars);
    if (this.bump?.prop) shake(this.bump.prop, (now - this.bump.at) / BUMP_MS);
  }

  /** Over to the hole, down, and back up by hand: out on the near side, facing the way back to the tile. */
  private moveInHole(fall: NonNullable<Renderer["fall"]>, now: number, dt: number, x: number, z: number): { height: number; yaw: number } {
    const { root } = this.stage.runner;
    const pose = (name: Parameters<typeof this.stage.runner.take>[0], rate = 16) => this.stage.runner.take(name, dt, rate);
    const t = (now - fall.at) / 1000;
    const part = (from: number, to: number) => smooth((t - from) / (to - from));
    if (t >= HOLE.back) this.fall = null;

    if (t < HOLE.jump) {
      const over = part(0, HOLE.over);
      root.position.x = x + (fall.x - x) * over;
      root.position.z = z + (fall.z + 0.1 - z) * over;
      pose("fall");
      const hop = 0.2 * Math.sin(Math.PI * Math.min(1, t / HOLE.over));
      const drop = Math.max(0, t - HOLE.over) / (HOLE.gone - HOLE.over);
      return { height: Math.max(-2.2, hop - 2.2 * drop ** 2), yaw: t < HOLE.gone ? 0 : Math.PI };
    }

    // Toward the player's own column, but still inside the opening.
    const edge = fall.x + 0.2 * Math.sign(x - fall.x);
    const out = part(HOLE.pull + 0.15, HOLE.up);
    const home = part(HOLE.knee + 0.08, HOLE.back);
    root.position.x = edge + (x - edge) * part(HOLE.knee, HOLE.back - 0.1);
    const climbing = fall.z + 0.2 + 0.52 * out;
    root.position.z = climbing + (z - climbing) * home;
    if (t >= HOLE.grab && !fall.grabbed) {
      fall.grabbed = true;
      playEffect("grab");
    }
    if (t < HOLE.pull) pose("reach", 20);
    else if (t < HOLE.pull + 0.2) pose("pull", 14);
    else if (t < HOLE.knee) pose("vault", 16);
    else if (t < HOLE.up) pose("land", 18);
    else pose(running((t - HOLE.up) * 18, 0.2), 20);
    const height = -2.2 + (2.2 - HANG_DEPTH) * part(HOLE.jump, HOLE.grab) + 0.62 * part(HOLE.pull, HOLE.pull + 0.24) + (HANG_DEPTH - 0.62) * part(HOLE.pull + 0.2, HOLE.up - 0.06);
    return { height, yaw: t < HOLE.up ? Math.PI : 0 };
  }
}

function smooth(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function shake(prop: Object3D, t: number): void {
  prop.rotation.x = t < 1 ? -0.35 * Math.sin(t * Math.PI * 3) * (1 - t) : 0;
}

export function restartAnimation(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
