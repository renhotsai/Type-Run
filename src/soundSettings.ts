export interface SoundSettings {
  music: boolean;
  effects: boolean;
}

const KEY = "type-run-sound";

/** What the player chose in this browser; everything is on until they say otherwise. */
export function loadSettings(): SoundSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SoundSettings> | null;
    return { music: saved?.music !== false, effects: saved?.effects !== false };
  } catch {
    return { music: true, effects: true };
  }
}

export function saveSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // it lasts until the page is closed
  }
}
