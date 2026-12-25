import { Effects, type Effect } from "./effects";
import { loadSettings, saveSettings, type SoundSettings } from "./soundSettings";

/** Every key asks for the music, so a file that fails to load must not be asked for each time. */
const RETRY_MS = 5000;

const settings = loadSettings();
let music: HTMLAudioElement | null = null;
let retryAt = 0;
let context: AudioContext | null = null;
let effects: Effects | null = null;
/** The effects take a moment to start, and what the first key or tap causes should be heard. */
let wokenAt = -Infinity;
/** Only that one: whatever else came before the start would sound all at once. */
let queued = false;
const WAKE_MS = 300;

/** Most browsers only allow sound after the player did something, so this runs on every key and click. */
function wake(): void {
  if (document.hidden) return;
  if (settings.music) startMusic();
  if (!settings.effects) return;
  try {
    context ??= new AudioContext();
    effects ??= new Effects(context);
    if (context.state === "running") return;
    wokenAt = performance.now();
    context.resume().catch(() => {});
  } catch {
    // the game goes on without it
  }
}

function startMusic(): void {
  if (performance.now() < retryAt) return;
  if (!music) {
    // As loud as it should be next to the effects: iPads ignore the volume set here.
    const player = new Audio(new URL("./audio/funkorama.mp3", import.meta.url).href);
    player.loop = true;
    // A media key can start it as well.
    player.addEventListener("play", () => {
      if (!settings.music || document.hidden) player.pause();
    });
    // A player that failed never tries again, also halfway through, so the next one is new.
    player.addEventListener("error", () => {
      if (music === player) music = null;
      retryAt = performance.now() + RETRY_MS;
    });
    music = player;
  }
  if (music.paused) music.play().catch(() => {}); // not allowed yet, or paused again
}

/** From the beginning, for the start of a run and the way out of one. While the music is off or not allowed yet, it only goes back to the start. */
export function restartMusic(): void {
  if (music) music.currentTime = 0;
  if (settings.music && !document.hidden) startMusic();
}

export function playEffect(effect: Effect): void {
  if (!settings.effects || !context) return;
  if (context.state === "running") queued = false;
  else if (queued || performance.now() - wokenAt > WAKE_MS) return;
  else queued = true;
  effects?.play(effect);
}

/** A foot touches the ground every half turn of the run cycle. */
export function playSteps(before: number, after: number): void {
  if (Math.floor(before / Math.PI) !== Math.floor(after / Math.PI)) playEffect("step");
}

/** Music at once where the browser allows it, or else from the first key or click on, a button for each kind, and silence while the tab is hidden. */
export function mountSound(buttons: Record<keyof SoundSettings, HTMLElement>): void {
  for (const type of ["keydown", "mousedown", "touchend"]) {
    window.addEventListener(type, (e) => {
      // A click on a button says itself what should play.
      if (!Object.values(buttons).some((button) => button.contains(e.target as Node))) wake();
    }, true);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      music?.pause();
      context?.suspend().catch(() => {});
    } else {
      if (settings.music) startMusic();
      context?.resume().catch(() => {});
    }
  });
  for (const kind of ["music", "effects"] as const) {
    const button = buttons[kind];
    const show = () => button.setAttribute("aria-pressed", String(settings[kind]));
    show();
    button.addEventListener("mousedown", (e) => e.preventDefault()); // the focus stays where it is
    button.addEventListener("click", () => {
      settings[kind] = !settings[kind];
      saveSettings(settings);
      show();
      if (kind === "music") {
        if (settings.music) startMusic();
        else music?.pause();
      }
      wake();
      button.blur(); // or Space and Enter would press it again during a run
    });
  }
  if (settings.music && !document.hidden) startMusic();
}
