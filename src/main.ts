import "./style.css";
import { Game, type MoveResult } from "./game";
import { LetterInput } from "./input";
import { mountKeyboardGate } from "./keyboardGate";
import { validateMap } from "./map";
import { createObstacleMap } from "./maps/obstacleMap";
import { Renderer } from "./render";

const map = createObstacleMap();
const validation = validateMap(map);
if (!validation.ok) {
  console.error("Map failed validation", validation.errors);
}

const game = new Game(map);
const $ = (id: string) => document.getElementById(id)!;
// Registered first (capture phase) so the unlocking key never reaches the game.
mountKeyboardGate(window, $("keyboard-gate"), $("keyboard-gate-copy") as HTMLButtonElement);
const renderer = new Renderer(game, $("viewport"), $("track"), $("lock"));

const stat = {
  time: $("stat-time"),
  progress: $("stat-progress"),
  falls: $("stat-falls"),
  jumpFails: $("stat-jump-fails"),
  misses: $("stat-misses"),
};
const finishEl = $("finish");

function elapsedMs(): number {
  const { startedAt, finishedAt } = game.stats;
  if (startedAt === null) return 0;
  return (finishedAt ?? performance.now()) - startedAt;
}

function updateHud(): void {
  const ms = elapsedMs();
  stat.time.textContent = (ms / 1000).toFixed(2);
  stat.progress.textContent = `${game.player.y} / ${map.length - 1}`;
  stat.falls.textContent = String(game.stats.falls);
  stat.jumpFails.textContent = String(game.stats.jumpFails);
  stat.misses.textContent = String(game.stats.misses);
}

function showFinish(): void {
  const s = game.stats;
  $("finish-detail").textContent =
    `${(elapsedMs() / 1000).toFixed(2)} 秒 · 掉洞 ${s.falls} · 跳失敗 ${s.jumpFails} · 打錯 ${s.misses}`;
  finishEl.hidden = false;
}

function restart(): void {
  game.reset();
  finishEl.hidden = true;
  renderer.sync(true);
  updateHud();
}

function present(result: MoveResult): void {
  if (result.kind === "ignored") return;
  renderer.sync();
  renderer.feedback(result);
  updateHud();
  if (result.kind === "move" && result.finished) showFinish();
}

/** Show a jump that ran out of time. */
function expireJump(): void {
  const expired = game.update();
  if (expired) present(expired);
}

const input = new LetterInput((letter) => {
  expireJump(); // a late second tap must show the failure before starting over
  present(game.handleLetter(letter));
});
if (validation.ok) {
  input.attach(window);
} else {
  document.querySelector(".help")!.textContent = "地圖驗證失敗，無法開始（詳見 console）。";
}

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" || (e.key === "Enter" && game.finished)) {
    e.preventDefault();
    restart();
  }
});

function tick(): void {
  expireJump();
  renderer.syncLock();
  if (game.stats.startedAt !== null && !game.finished) updateHud();
  requestAnimationFrame(tick);
}
updateHud();
requestAnimationFrame(tick);

// Exposed for debugging in the browser console (dev server only).
if (import.meta.env.DEV) {
  (window as unknown as { typeRun: unknown }).typeRun = { game, map, validation };
}
