import "./style.css";
import { mountCopyButton } from "./copyButton";
import { Game, type MoveResult } from "./game";
import { generateMap } from "./generator";
import { LetterInput } from "./input";
import { mountKeyboardGate } from "./keyboardGate";
import { validateMap } from "./map";
import { Renderer } from "./render";
import { randomSeed, seedFromUrl, urlWithSeed, urlWithoutSeed } from "./seed";

const $ = (id: string) => document.getElementById(id)!;
// Registered first (capture phase) so the unlocking key never reaches the game.
mountKeyboardGate(window, $("keyboard-gate"), $("keyboard-gate-copy") as HTMLButtonElement);

const stat = {
  time: $("stat-time"),
  progress: $("stat-progress"),
  falls: $("stat-falls"),
  jumpFails: $("stat-jump-fails"),
  misses: $("stat-misses"),
};
const finishEl = $("finish");
const helpEl = document.querySelector(".help")!;
const helpText = helpEl.textContent;

// A shared link opens its own map; anything else starts on a random one.
let { game, renderer, playable } = createRun(seedFromUrl(location.href) ?? randomSeed());

function createRun(seed: number) {
  const map = generateMap(seed);
  const { ok, errors } = validateMap(map);
  if (!ok) console.error(`Map ${seed} failed validation`, errors);
  helpEl.textContent = ok ? helpText : "地圖驗證失敗，請按 Esc 換一張（詳見 console）。";
  const game = new Game(map);
  return { game, renderer: new Renderer(game, $("viewport"), $("track"), $("lock")), playable: ok };
}

function elapsedMs(): number {
  const { startedAt, finishedAt } = game.stats;
  if (startedAt === null) return 0;
  return (finishedAt ?? performance.now()) - startedAt;
}

function updateHud(): void {
  const ms = elapsedMs();
  stat.time.textContent = (ms / 1000).toFixed(2);
  stat.progress.textContent = `${game.player.y} / ${game.map.length - 1}`;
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

/** Every restart is a new map, so the address must stop pointing at a shared one. */
function restart(): void {
  history.replaceState(history.state, "", urlWithoutSeed(location.href));
  ({ game, renderer, playable } = createRun(randomSeed()));
  finishEl.hidden = true;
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
  if (!playable) return;
  expireJump(); // a late second tap must show the failure before starting over
  present(game.handleLetter(letter));
});
input.attach(window);

const copyMapButton = $("copy-map") as HTMLButtonElement;
mountCopyButton(
  window,
  copyMapButton,
  () => urlWithSeed(location.href, game.map.seed),
  { copied: "已複製連結", failed: "無法複製，請改複製網址列" },
  (link) => {
    // The failure can arrive late, after the player moved on to another map.
    if (link === urlWithSeed(location.href, game.map.seed)) history.replaceState(history.state, "", link);
  },
);
// Give up focus once used, so the next Enter starts a new map instead of copying again.
copyMapButton.addEventListener("click", () => copyMapButton.blur());

window.addEventListener("keydown", (e) => {
  if (e.repeat || (e.target === copyMapButton && e.key === "Enter")) return;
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
  Object.defineProperty(window, "typeRun", { get: () => ({ game, seed: game.map.seed }) });
}
