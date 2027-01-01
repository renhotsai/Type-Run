import "./style.css";
import { ArticleCourse } from "./articleCourse";
import { BoardsScreen } from "./boardsScreen";
import type { Article, ArticleLevel } from "./articles";
import { renderPenalties, renderWritten, typosIn } from "./articleScreens";
import { mountCopyButton } from "./copyButton";
import { element } from "./dom";
import { formatCost, penalty, seconds } from "./format";
import { Game, type MoveResult } from "./game";
import { generateMap, generateScoreMap } from "./generator";
import { LetterInput } from "./input";
import { mountKeyboardGate } from "./keyboardGate";
import { Leaderboard } from "./leaderboard";
import { TicketPool, fetchTop } from "./leaderboardApi";
import type { Ticket } from "./leaderboardTypes";
import { mapCourse, validateMap } from "./map";
import { Renderer, restartAnimation } from "./render";
import { SCORE_BOARD, costOf } from "./replay";
import { SCORE_RUN_MS, comboMultiplier } from "./scoring";
import { randomSeed, seedFromUrl, urlWithSeed, urlWithoutSeed } from "./seed";
import { SettingsPanel } from "./settingsPanel";
import { mountSound, playEffect, restartMusic } from "./sound";
import { Stage } from "./stage";
import { rememberTutorial, tipAfter, tipAt, tutorialCourse, tutorialSeen } from "./tutorial";
import { StartScreen, type EasyMode } from "./startScreen";
import { loadOutfit, lookOn, wardrobeDate } from "./outfit";
import { WardrobeScene } from "./wardrobeScene";
import { WardrobeScreen } from "./wardrobeScreen";

const $ = (id: string) => document.getElementById(id)!;
// Registered first (capture phase) so the unlocking key never reaches the game.
mountKeyboardGate(window, $("keyboard-gate"), $("keyboard-gate-copy") as HTMLButtonElement);
mountSound({ music: $("sound-music"), effects: $("sound-effects") });
const settings = new SettingsPanel($("settings"), $("settings-open"), $("settings-panel"));

const stat = {
  time: $("stat-time"),
  penalty: $("stat-penalty"),
  progress: $("stat-progress"),
  score: $("stat-score"),
  combo: $("stat-combo"),
  falls: $("stat-falls"),
};
const finishEl = $("finish");

/** The city behind every screen, or null when the browser can't draw 3D. */
const stage = makeStage();
/** What the city shows: the menu, or the last run. */
let view: { frame(now: number): void } | null = null;

function makeStage(): Stage | null {
  try {
    return new Stage($("stage"));
  } catch (error) {
    console.error(error);
    return null;
  }
}

// Phones only get the notice, so a tap on it plays a little.
$("keyboard-gate").addEventListener("click", (e) => {
  if ((e.target as Element).closest("button, a")) playEffect("combo");
  else if (!stage || stage.hop()) playEffect("jump");
});

interface Run {
  game: Game;
  renderer: Renderer;
  seed: number;
  mode: EasyMode;
  /** Set when the run writes an article, null on a random map. */
  writing: { article: Article; course: ArticleCourse } | null;
  playable: boolean;
  /** Set for the tutorial: where the player goes from there. */
  afterTutorial: (() => void) | null;
  /** The board this run can go on, null for Easy Race. */
  board: string | null;
  ticket: Ticket | null;
  /** As of the last key, to tell what the next one changed. */
  shown: { mistakes: number; score: number; multiplier: number };
}

const SCREENS = ["menu", "boards", "wardrobe", "reading", "run", "result"] as const;
let screen: (typeof SCREENS)[number] = "menu";
let run: Run | null = null;
/** The article on the reading screen. */
let reading: Article | null = null;

const tickets = new TicketPool();
const leaderboard = new Leaderboard($("leaderboard"), () => {
  if (screen === "result") $("result-again").focus();
  else (document.activeElement as HTMLElement | null)?.blur(); // Enter starts the next run
  showFinishHint();
});

function show(next: typeof screen): void {
  settings.leave();
  leaderboard.close();
  visit++;
  screen = next;
  for (const id of SCREENS) $(id).hidden = id !== next;
  if (next !== "run") run = null;
}

function showMenu(): void {
  (document.activeElement as HTMLElement | null)?.blur();
  show("menu");
  view = startScreen;
}

/** The main menu, where every visit starts. */
function openHome(): void {
  stage?.runner.wear(lookOn(loadOutfit(), wardrobeDate(location.href)));
  showMenu();
  startScreen.showHome(sharedSeed !== null);
}

/** The difficulties, or the articles of one of them. */
function openLevels(level?: ArticleLevel): void {
  forgetSharedMap();
  if (screen === "run" || screen === "result") restartMusic(); // not between menus
  showMenu();
  if (level) startScreen.showArticles(level);
  else startScreen.showLevels(suggestEasy);
}

/** After the main menu and the tutorial: a shared link opens its own map, anything else the difficulties. */
function openNext(): void {
  if (sharedSeed === null) openLevels();
  else startEasy("race", sharedSeed);
}

/** From the end of the tutorial until the first real run. */
let suggestEasy = false;

/** From the link that was opened, until the player goes for another map. */
let sharedSeed = seedFromUrl(location.href);

/** The address must stop pointing at a shared map once the player leaves it. */
function forgetSharedMap(): void {
  sharedSeed = null;
  history.replaceState(history.state, "", urlWithoutSeed(location.href));
}

/** Goes up with every change of screen, so a start that was waiting is called off. */
let visit = 0;
/** The visit that waits for a ticket. */
let waiting = -1;

const FETCHING = "Fetching a fresh map...";

/** Take a ticket and start, waiting a moment when the server hasn't sent one yet. */
async function startRanked(start: (ticket: Ticket | null) => void): Promise<void> {
  if (waiting === visit) return;
  let ticket = tickets.take();
  if (!ticket) {
    const here = visit;
    waiting = here;
    run = null; // no typing on in the old run
    $("run").classList.remove("started"); // the message below must show
    $("help").textContent = $("finish-hint").textContent = FETCHING;
    await tickets.ready();
    if (here !== visit) return;
    waiting = -1;
    ticket = tickets.take();
  }
  start(ticket);
}

function startScore(): void {
  void startRanked((ticket) => {
    forgetSharedMap(); // not before, or it would be lost when the wait is called off
    startEasy("score", ticket?.seed, ticket);
  });
}

function startEasy(mode: EasyMode, givenSeed?: number, ticket: Ticket | null = null): void {
  const seed = givenSeed ?? randomSeed();
  const map = mode === "score" ? generateScoreMap(seed) : generateMap(seed);
  const { ok, errors } = validateMap(map);
  if (!ok) console.error(`Map ${seed} failed validation`, errors);
  $("help").textContent = ok
    ? "Type a glowing letter to move forward, left or right. Esc for a new map."
    : "Oops, this map is broken. Press Esc for a new one.";
  startRun(new Game(mapCourse(map), undefined, mode === "score" ? SCORE_RUN_MS : null), seed, mode, null, ok, mode === "score" ? SCORE_BOARD : null, ticket);
}

function openReading(article: Article): void {
  forgetSharedMap();
  reading = article;
  $("reading-title").textContent = article.title;
  $("reading-text").textContent = article.text;
  $("reading-source").textContent = article.source ?? "";
  show("reading");
  tickets.fill();
  const best = $("reading-best");
  best.textContent = "";
  fetchTop(article.id)
    .then(([first]) => {
      if (reading !== article) return;
      best.textContent = first ? `Time to beat: ${formatCost(article.id, first.cost)} by ${first.name}` : "No times yet. Be the first!";
    })
    .catch(() => {}); // the game goes on without it
  $("reading-start").focus();
}

function startArticle(article: Article, ticket: Ticket | null): void {
  const seed = ticket?.seed ?? randomSeed();
  const course = new ArticleCourse(article.text, seed);
  $("help").textContent = "Type the text. Every key moves you one row ahead: left, straight or right. Esc to start over.";
  startRun(new Game(course), seed, "race", { article, course }, true, article.id, ticket);
}

function startRun(
  game: Game,
  seed: number,
  mode: EasyMode,
  writing: Run["writing"],
  playable: boolean,
  board: string | null,
  ticket: Ticket | null,
  afterTutorial: Run["afterTutorial"] = null,
): void {
  if (!afterTutorial) suggestEasy = false;
  // Give up focus, so keys go to the game and not to the button that started it.
  (document.activeElement as HTMLElement | null)?.blur();
  finishEl.hidden = true;
  $("pop").classList.remove("show"); // or it plays again when the run appears
  $("stat-time-label").textContent = mode === "score" ? "Time left" : "Time";
  for (const el of document.querySelectorAll<HTMLElement>("[data-mode]")) el.hidden = el.dataset.mode !== mode;
  stat.penalty.parentElement!.hidden = mode !== "race" || !!writing; // an article tells it in the result
  $("guide").hidden = !!writing; // for Easy, where the obstacles are learned
  $("guide-note").textContent =
    mode === "score"
      ? "Every row forward is 10 points. Keep a clean streak going for up to ×2! A mistake costs 10 points and your combo, and a crash makes you dizzy for 1 second."
      : "Get to the finish, fast! Every mistake adds half a second, and a crash makes you dizzy for 1 second. So don't just mash!";
  $("run").classList.toggle("tutorial", !!afterTutorial);
  $("tip").hidden = !afterTutorial;
  $("run-menu").textContent = afterTutorial ? "Skip tutorial (Esc)" : "Change level";
  $("run-text").hidden = !writing;
  $("run-text-title").textContent = writing?.article.title ?? "";
  $("run-text-body").textContent = writing?.article.text ?? "";
  show("run");
  if (!stage) {
    $("help").textContent = "Type Run needs 3D graphics (WebGL), and this browser has them turned off.";
    return;
  }
  restartMusic();
  const renderer = new Renderer(game, stage, $("viewport"), $("lock"));
  view = renderer;
  run = { game, renderer, seed, mode, writing, playable, afterTutorial, board, ticket, shown: { mistakes: 0, score: 0, multiplier: 1 } };
  updateHud(run);
}

/** For new players who want it, and for T on the main menu. Once started, the question doesn't come up again. */
function startTutorial(): void {
  if (!stage) return openNext(); // nothing to show it on
  rememberTutorial();
  showTip(tipAt(0));
  startRun(new Game(tutorialCourse()), 0, "race", null, true, null, null, leaveTutorial);
}

/** Finished or skipped. */
function leaveTutorial(): void {
  suggestEasy = true;
  openNext();
}

function showTip(tip: string): void {
  const parts = tip.split(/\[(.+?)\]/).map((part, i) => (i % 2 ? element("kbd", "", part) : part));
  $("tip").replaceChildren(...parts);
}

const percent = (share: number) => `${Math.floor(share * 100)}%`; // rounded down, so 100% always means no mistakes
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function updateHud({ game, mode, writing }: Run): void {
  $("run").classList.toggle("started", game.stats.startedAt !== null && !game.finished);
  if (mode === "score") {
    // Rounded up, so 0.0 only shows when time is really up.
    stat.time.textContent = (Math.ceil(Math.max(0, SCORE_RUN_MS - game.elapsedMs) / 100) / 10).toFixed(1);
    stat.score.textContent = String(game.player.score);
    stat.combo.textContent = `${game.player.combo} ×${comboMultiplier(game.player.combo)}`;
  } else {
    stat.time.textContent = seconds(writing ? game.elapsedMs : game.raceMs);
    stat.penalty.textContent = `+${penalty(game.mistakes)} s`;
  }
  stat.progress.textContent = writing
    ? percent(writing.course.progress)
    : `${game.player.y} / ${game.course.rows - 1}`;
  stat.falls.textContent = String(game.stats.falls);
}

/** How a Race result adds up: the time run, the penalty and what it is for. */
function showRaceSum(root: HTMLElement, { mistakes, elapsedMs, stats, course }: Game): void {
  if (!mistakes) {
    root.textContent = stats.falls || stats.crashes ? "No penalties. Just watch where you're going!" : "Not a single mistake. Show-off!";
    return;
  }
  const total = document.createElement("b");
  total.className = "penalty";
  total.textContent = `+ ${penalty(mistakes)} s penalty`;
  const reasons = document.createElement("span");
  reasons.className = "reasons";
  reasons.textContent = [
    stats.misses && count(stats.misses, "wrong key"),
    course.typos && count(course.typos, "typo"),
  ].filter(Boolean).join(", ") + `, ${penalty(1)} s each`;
  root.replaceChildren(`${seconds(elapsedMs)} s running `, total, reasons);
}

function showFinish(run: Run): void {
  const { game, mode, writing } = run;
  const { falls, crashes } = game.stats;
  if (writing) {
    showResult(game, writing);
    showBoard(run, $("result-board"));
    return;
  }
  const isScore = mode === "score";
  $("finish-title").textContent = isScore ? "Time's up!" : "You made it!";
  $("finish-result").textContent = isScore ? `${game.player.score} pts` : `${seconds(game.raceMs)} s`;
  if (isScore) $("finish-sum").textContent = `${count(game.player.y, "row")} · Best combo ${game.player.bestCombo}`;
  else showRaceSum($("finish-sum"), game);
  $("finish-detail").textContent =
    `${Math.round(game.cpm)} keys per minute · ${percent(game.accuracy)} accuracy · ${count(falls, "fall")} · ${count(crashes, "crash", "crashes")}`;
  $("copy-map").hidden = isScore;
  showBoard(run, $("finish-board"));
  showFinishHint();
  finishEl.hidden = false;
}

function showBoard({ game, board, ticket }: Run, host: HTMLElement): void {
  if (!board) return;
  host.append($("leaderboard"));
  leaderboard.show({ board, cost: costOf(board, game), log: game.log, ticket });
}

function showFinishHint(): void {
  $("finish-hint").textContent = leaderboard.asksName
    ? "Enter posts it, Esc skips to a new run"
    : run?.mode === "score"
      ? "Press Enter to go again"
      : "Press Enter for a new map";
}

function showResult(game: Game, { article, course }: NonNullable<Run["writing"]>): void {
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
  $("result-accuracy").textContent = percent(game.accuracy);
  $("result-time").textContent = `${seconds(game.raceMs)} s`;
  $("result-cpm").textContent = String(Math.round(game.cpm));
  $("result-falls").textContent = String(game.stats.falls);
  $("result-crashes").textContent = String(game.stats.crashes);
  showRaceSum($("result-sum"), game);
  renderPenalties($("result-penalties"), typosIn(article.text, course.written), game.stats.misses);
  show("result");
}

/** Esc, or Enter after finishing: the same kind of run from the beginning. */
function restart(): void {
  if (run?.afterTutorial) {
    run.afterTutorial();
  } else if (run?.writing) {
    openReading(run.writing.article);
  } else if (run) {
    forgetSharedMap(); // every restart is a new map
    if (run.mode === "score") startScore();
    else startEasy("race");
  }
}

function present(run: Run, result: MoveResult): void {
  if (result.kind === "ignored") return;
  run.renderer.sync();
  run.renderer.feedback(result);
  if (run.afterTutorial) return presentTutorial(run, run.afterTutorial, result);
  popChange(run);
  updateHud(run);
  if (!run.game.finished) return;
  playEffect("finish");
  showFinish(run);
}

/** Time to see the runner cheer behind the finish line. */
const CHEER_MS = 1800;

/** No penalties and no result, only the next tip. */
function presentTutorial({ game }: Run, next: () => void, result: MoveResult): void {
  const tip = tipAfter(result, game);
  if (tip) showTip(tip);
  if (!game.finished) return;
  playEffect("finish");
  const here = visit;
  window.setTimeout(() => here === visit && next(), CHEER_MS);
}

/** Tell the player at once what a mistake cost, or that the multiplier went up. */
function popChange({ game, mode, writing, shown }: Run): void {
  const { score, combo } = game.player;
  const multiplier = comboMultiplier(combo);
  let text = "";
  if (game.mistakes > shown.mistakes) {
    if (writing) text = ""; // told in the result, with the typos
    else if (mode === "race") text = `+${penalty(game.mistakes - shown.mistakes)} s`;
    else text = score < shown.score ? `−${shown.score - score}` : "Oops!"; // nothing left to take
  } else if (mode === "score" && multiplier > shown.multiplier) {
    text = `×${multiplier}!`;
    playEffect("combo");
  }
  Object.assign(shown, { mistakes: game.mistakes, score, multiplier });
  if (!text) return;
  const pop = $("pop");
  pop.textContent = text;
  pop.classList.toggle("bad", !text.startsWith("×"));
  restartAnimation(pop, "show");
}

/** Show a jump that ran out of time, or the end of the run. */
function checkTime(run: Run, at?: number): void {
  const expired = run.game.update(at);
  if (expired) present(run, expired);
}

const input = new LetterInput(
  (letter) => {
    settings.leave();
    if (screen === "menu") startScreen.type(letter);
    if (screen === "boards") boards.type(letter);
    if (screen === "wardrobe") wardrobe.type(letter);
    if (!run) return;
    // One time for both, or a jump could run out in between and its crash would never show.
    const at = Math.round(performance.now());
    checkTime(run, at); // a late second tap must show the failure before starting over
    present(run, run.game.handleLetter(letter, at));
  },
  // Outside a run, keys such as Space belong to the buttons on screen, and Space
  // also does during a run when the player has tabbed to one.
  (letter) =>
    screen === "menu" || screen === "boards" || screen === "wardrobe"
      ? /^[A-Z]$/.test(letter)
      : !!run?.playable && run.game.course.keys.test(letter) &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(letter === " " && document.activeElement instanceof HTMLButtonElement),
);
input.attach(window);

const startScreen = new StartScreen($("menu"), () => stage, {
  play: () => (stage && !tutorialSeen() ? startScreen.askTutorial() : openNext()),
  answer: (tutorial) => {
    if (tutorial) return startTutorial();
    rememberTutorial();
    leaveTutorial();
  },
  boards: openBoards,
  wardrobe: openWardrobe,
  tutorial: startTutorial,
  easy: (mode) => (mode === "score" ? startScore() : startEasy(mode)),
  article: openReading,
  home: openHome,
  levels: () => openLevels(),
});
const boards = new BoardsScreen(
  $("boards"),
  (article) => {
    if (article) return openReading(article);
    startScore();
    if (screen === "boards") boards.wait(FETCHING); // no ticket yet
  },
  () => void visit++,
  openHome,
);
function openBoards(): void {
  show("boards");
  boards.open();
}
const wardrobe = new WardrobeScreen(
  $("wardrobe"),
  (look) => stage?.runner.wear(look),
  () => view instanceof WardrobeScene && view.turnAround(),
  openHome,
);
function openWardrobe(): void {
  if (!stage) return;
  show("wardrobe");
  view = new WardrobeScene(stage, () => innerWidth - $("wardrobe").getBoundingClientRect().left);
  wardrobe.open();
}
$("reading-start").addEventListener("click", () => {
  const article = reading;
  if (article) void startRanked((ticket) => startArticle(article, ticket));
});
$("result-again").addEventListener("click", () => reading && openReading(reading));
$("run-menu").addEventListener("click", () => (run?.afterTutorial ? restart() : openLevels()));
for (const id of ["reading-menu", "result-menu"]) $(id).addEventListener("click", () => openLevels(reading?.level));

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
  if (e.isComposing || e.keyCode === 229) return; // Esc and Enter belong to the input method
  const onButton = e.target instanceof HTMLButtonElement;
  if (e.repeat) {
    // A held Enter must not click through one screen after another.
    if (onButton && e.key === "Enter") e.preventDefault();
    return;
  }
  if (screen === "wardrobe" && !(e.altKey || e.ctrlKey || e.metaKey) && wardrobe.press(e)) {
    e.preventDefault();
  } else if (screen === "boards" && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !(e.altKey || e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    boards.step(e.key === "ArrowLeft" ? -1 : 1);
  } else if (e.key === "Escape") {
    e.preventDefault();
    if (settings.dismiss()) return;
    if (screen === "run") restart();
    else if (screen === "menu") startScreen.press("Esc");
    else if (screen === "boards" || screen === "wardrobe") openHome();
    else openLevels(reading?.level);
  } else if (e.key === "Enter" && screen === "menu" && !onButton && !(e.target instanceof HTMLAnchorElement)) {
    e.preventDefault();
    settings.leave();
    startScreen.press("Enter");
  } else if (e.key === "Enter" && !onButton && !(e.target instanceof HTMLInputElement) && run?.game.finished) {
    e.preventDefault();
    if (leaderboard.asksName) leaderboard.focus();
    else restart();
  }
});

function tick(now: number): void {
  if (run) {
    checkTime(run);
    if (run.game.stats.startedAt !== null && !run.game.finished) updateHud(run);
  }
  view?.frame(now);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

tickets.fill();
openHome();

// Exposed for debugging in the browser console (dev server only).
if (import.meta.env.DEV) {
  Object.defineProperty(window, "typeRun", { get: () => run });
}
