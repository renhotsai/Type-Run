import "./style.css";
import { ArticleCourse } from "./articleCourse";
import type { Article, ArticleLevel } from "./articles";
import { renderWritten } from "./articleScreens";
import { mountCopyButton } from "./copyButton";
import { Game, type MoveResult } from "./game";
import { generateMap } from "./generator";
import { LetterInput } from "./input";
import { mountKeyboardGate } from "./keyboardGate";
import { mapCourse, validateMap } from "./map";
import { Renderer } from "./render";
import { randomSeed, seedFromUrl, urlWithSeed, urlWithoutSeed } from "./seed";
import { StartScreen } from "./startScreen";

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

interface Run {
  game: Game;
  renderer: Renderer;
  seed: number;
  /** Set when the run writes an article, null on a random map. */
  writing: { article: Article; course: ArticleCourse } | null;
  playable: boolean;
}

const SCREENS = ["menu", "reading", "run", "result"] as const;
let screen: (typeof SCREENS)[number] = "menu";
let run: Run | null = null;
/** The article on the reading screen. */
let reading: Article | null = null;

function show(next: typeof screen): void {
  screen = next;
  for (const id of SCREENS) $(id).hidden = id !== next;
  if (next !== "run") run = null;
}

/** The start screen: the difficulties, or the articles of one of them. */
function openMenu(level?: ArticleLevel): void {
  forgetSharedMap();
  (document.activeElement as HTMLElement | null)?.blur();
  show("menu");
  if (level) startScreen.showArticles(level);
  else startScreen.showLevels();
}

/** The address must stop pointing at a shared map once the player leaves it. */
function forgetSharedMap(): void {
  history.replaceState(history.state, "", urlWithoutSeed(location.href));
}

function startEasy(seed = randomSeed()): void {
  const map = generateMap(seed);
  const { ok, errors } = validateMap(map);
  if (!ok) console.error(`Map ${seed} failed validation`, errors);
  $("help").textContent = ok
    ? "Type a glowing letter to move forward, left or right. Esc for a new map."
    : "Oops, this map is broken. Press Esc for a new one.";
  startRun(new Game(mapCourse(map)), seed, null, ok);
}

function openReading(article: Article): void {
  reading = article;
  $("reading-title").textContent = article.title;
  $("reading-text").textContent = article.text;
  $("reading-source").textContent = article.source ?? "";
  show("reading");
  $("reading-start").focus();
}

function startArticle(article: Article): void {
  const seed = randomSeed();
  const course = new ArticleCourse(article.text, seed);
  $("help").textContent = "Type the text. Every key moves you one row ahead: left, straight or right. Esc to start over.";
  startRun(new Game(course), seed, { article, course }, true);
}

function startRun(game: Game, seed: number, writing: Run["writing"], playable: boolean): void {
  // Give up focus, so keys go to the game and not to the button that started it.
  (document.activeElement as HTMLElement | null)?.blur();
  finishEl.hidden = true;
  $("guide-note").hidden = !writing;
  $("guide-hurdle-mark").textContent = writing ? "+D" : "×2";
  $("guide-hurdle").textContent = writing
    ? "Hurdle: type its letter and the next one, fast!"
    : "Hurdle: double-tap its letter, fast!";
  $("run-text").hidden = !writing;
  $("run-text-title").textContent = writing?.article.title ?? "";
  $("run-text-body").textContent = writing?.article.text ?? "";
  show("run");
  run = { game, renderer: new Renderer(game, $("viewport"), $("track"), $("lock")), seed, writing, playable };
  updateHud(run);
}

function elapsedMs({ stats }: Game): number {
  if (stats.startedAt === null) return 0;
  return (stats.finishedAt ?? performance.now()) - stats.startedAt;
}

function updateHud({ game, writing }: Run): void {
  stat.time.textContent = (elapsedMs(game) / 1000).toFixed(2);
  stat.progress.textContent = writing
    ? `${Math.floor(writing.course.progress * 100)}%`
    : `${game.player.y} / ${game.course.rows - 1}`;
  stat.falls.textContent = String(game.stats.falls);
  stat.jumpFails.textContent = String(game.stats.jumpFails);
  stat.misses.textContent = String(game.stats.misses);
}

function showFinish({ game, writing }: Run): void {
  const s = game.stats;
  const seconds = (elapsedMs(game) / 1000).toFixed(2);
  if (writing) {
    showResult(writing, seconds, `Falls ${s.falls} · Failed jumps ${s.jumpFails} · Missed keys ${s.misses}`);
    return;
  }
  $("finish-detail").textContent = `${seconds} s · Falls ${s.falls} · Failed jumps ${s.jumpFails} · Missed keys ${s.misses}`;
  finishEl.hidden = false;
}

function showResult({ article, course }: NonNullable<Run["writing"]>, seconds: string, detail: string): void {
  let showsOwn = false;
  const toggle = () => {
    showsOwn = !showsOwn;
    $("result-heading").textContent = showsOwn ? "What you typed" : "The original";
    $("result-compare").textContent = showsOwn ? "Show original" : "Show mine";
    if (showsOwn) renderWritten($("result-text"), course.written);
    else $("result-text").textContent = article.text;
  };
  toggle();
  $("result-compare").onclick = toggle;
  // Rounded down, so 100% always means no mistakes.
  $("result-accuracy").textContent = `${Math.floor(course.accuracy * 100)}%`;
  $("result-time").textContent = `${seconds} s`;
  $("result-detail").textContent = detail;
  show("result");
}

/** Esc, or Enter after finishing: the same kind of run from the beginning. */
function restart(): void {
  if (run?.writing) {
    openReading(run.writing.article);
  } else if (run) {
    forgetSharedMap(); // every restart is a new map
    startEasy();
  }
}

function present(run: Run, result: MoveResult): void {
  if (result.kind === "ignored") return;
  run.renderer.sync();
  run.renderer.feedback(result);
  updateHud(run);
  if (result.kind === "move" && result.finished) showFinish(run);
}

/** Show a jump that ran out of time. */
function expireJump(run: Run): void {
  const expired = run.game.update();
  if (expired) present(run, expired);
}

const input = new LetterInput(
  (letter) => {
    if (screen === "menu") startScreen.type(letter);
    if (!run) return;
    expireJump(run); // a late second tap must show the failure before starting over
    present(run, run.game.handleLetter(letter));
  },
  // Outside a run, keys such as Space belong to the buttons on screen, and Space
  // also does during a run when the player has tabbed to one.
  (letter) =>
    screen === "menu"
      ? /^[A-Z]$/.test(letter)
      : !!run?.playable && !run.game.finished && run.game.course.keys.test(letter) &&
        !(letter === " " && document.activeElement instanceof HTMLButtonElement),
);
input.attach(window);

const startScreen = new StartScreen($("menu"), () => startEasy(), openReading);
$("reading-start").addEventListener("click", () => reading && startArticle(reading));
$("result-again").addEventListener("click", () => reading && openReading(reading));
$("run-menu").addEventListener("click", () => openMenu());
for (const id of ["reading-menu", "result-menu"]) $(id).addEventListener("click", () => openMenu(reading?.level));

const copyMapButton = $("copy-map") as HTMLButtonElement;
const mapLink = () => urlWithSeed(location.href, run!.seed);
mountCopyButton(
  window,
  copyMapButton,
  mapLink,
  { copied: "Link copied!", failed: "Couldn't copy. Grab it from the address bar." },
  (link) => {
    // The failure can arrive late, after the player moved on to another map.
    if (run && !run.writing && link === mapLink()) history.replaceState(history.state, "", link);
  },
);
// Give up focus once used, so the next Enter starts a new map instead of copying again.
copyMapButton.addEventListener("click", () => copyMapButton.blur());

window.addEventListener("keydown", (e) => {
  const onButton = e.target instanceof HTMLButtonElement;
  if (e.repeat) {
    // A held Enter must not click through one screen after another.
    if (onButton && e.key === "Enter") e.preventDefault();
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    if (screen === "run") restart();
    else if (screen === "menu") openMenu();
    else openMenu(reading?.level);
  } else if (e.key === "Enter" && !onButton && run?.game.finished) {
    e.preventDefault();
    restart();
  }
});

function tick(): void {
  if (run) {
    expireJump(run);
    run.renderer.syncLock();
    if (run.game.stats.startedAt !== null && !run.game.finished) updateHud(run);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// A shared link opens its own map; anything else starts on the menu.
const sharedSeed = seedFromUrl(location.href);
if (sharedSeed === null) openMenu();
else startEasy(sharedSeed);

// Exposed for debugging in the browser console (dev server only).
if (import.meta.env.DEV) {
  Object.defineProperty(window, "typeRun", { get: () => run });
}
