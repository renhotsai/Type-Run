import "./style.css";
import { Game } from "./game";
import { LetterInput } from "./input";
import { mountKeyboardGate } from "./keyboardGate";
import { validateMap } from "./map";
import { createTestMap } from "./maps/testMap";
import { Renderer } from "./render";

const map = createTestMap();
const validation = validateMap(map);
if (!validation.ok) {
  console.error("Map failed validation", validation.errors);
}

const game = new Game(map);
const $ = (id: string) => document.getElementById(id)!;
// Registered first (capture phase) so the unlocking key never reaches the game.
mountKeyboardGate(window, $("keyboard-gate"), $("keyboard-gate-copy") as HTMLButtonElement);
const renderer = new Renderer(game, $("viewport"), $("track"));

const stat = {
  time: $("stat-time"),
  progress: $("stat-progress"),
  combo: $("stat-combo"),
  best: $("stat-best"),
  misses: $("stat-misses"),
  cpm: $("stat-cpm"),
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
  stat.combo.textContent = String(game.player.combo);
  stat.best.textContent = String(game.player.bestCombo);
  stat.misses.textContent = String(game.stats.misses);
  stat.cpm.textContent = ms >= 1000 ? String(Math.round(game.stats.moves / (ms / 60000))) : "0";
}

function showFinish(): void {
  const s = game.stats;
  const total = s.moves + s.misses;
  const acc = total ? ((s.moves / total) * 100).toFixed(1) : "100";
  $("finish-detail").textContent =
    `${(elapsedMs() / 1000).toFixed(2)} 秒 · ${s.moves} 步 · ${s.misses} 錯誤 · 準確率 ${acc}%`;
  finishEl.hidden = false;
}

function restart(): void {
  game.reset();
  finishEl.hidden = true;
  renderer.sync(true);
  updateHud();
}

const input = new LetterInput((letter) => {
  const result = game.handleLetter(letter);
  if (result.kind === "ignored") return;
  renderer.sync();
  renderer.feedback(result);
  updateHud();
  if (result.kind === "move" && result.finished) showFinish();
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
  if (game.stats.startedAt !== null && !game.finished) updateHud();
  requestAnimationFrame(tick);
}
updateHud();
requestAnimationFrame(tick);

// Exposed for debugging in the browser console (dev server only).
if (import.meta.env.DEV) {
  (window as unknown as { typeRun: unknown }).typeRun = { game, map, validation };
}
