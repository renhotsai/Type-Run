import { Effects, type Effect } from "./effects";
import { loadSettings, saveSettings, type SoundSettings } from "./soundSettings";

const MUSIC_VOLUME = 0.3;

const settings = loadSettings();
let music: HTMLAudioElement | null = null;
/** Set once the browser really plays; from then on only the settings and the tab decide. */
let musicStarted = false;
let context: AudioContext | null = null;
let effects: Effects | null = null;

/** Browsers only allow sound after the player did something, so this runs on every key and click. */
function wake(): void {
  if (document.hidden || document.documentElement.classList.contains("keyboard-locked")) return;
  if (settings.music && !musicStarted) startMusic();
  if (!settings.effects) return;
  try {
    context ??= new AudioContext();
    effects ??= new Effects(context);
    if (context.state !== "running") context.resume().catch(() => {});
  } catch {
    // the game goes on without it
  }
}

function startMusic(): void {
  if (!music) {
    music = new Audio(new URL("./audio/funkorama.mp3", import.meta.url).href);
    music.loop = true;
    music.volume = MUSIC_VOLUME;
  }
  if (!music.paused) return; // still on its way
  music.play().then(
    () => (musicStarted = true),
    () => {}, // not allowed yet, or it can't be loaded
  );
}

export function playEffect(effect: Effect): void {
  if (settings.effects && context?.state === "running") effects?.play(effect);
}

/** A foot touches the ground every half turn of the run cycle. */
export function playSteps(before: number, after: number): void {
  if (Math.floor(before / Math.PI) !== Math.floor(after / Math.PI)) playEffect("step");
}

/** Sound from the first key or click on, a button for each kind, and silence while the tab is hidden. */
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
      if (settings.music && musicStarted) startMusic();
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
}
