import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSettings, saveSettings } from "../src/soundSettings";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});

describe("sound settings", () => {
  it("plays everything until the player turns something off, and remembers that", () => {
    expect(loadSettings()).toEqual({ music: true, effects: true });
    saveSettings({ music: false, effects: true });
    expect(loadSettings()).toEqual({ music: false, effects: true });
  });

  it("survives broken or forbidden storage", () => {
    store.set("type-run-sound", "{");
    expect(loadSettings()).toEqual({ music: true, effects: true });
    vi.stubGlobal("localStorage", undefined);
    expect(loadSettings()).toEqual({ music: true, effects: true });
    expect(() => saveSettings({ music: false, effects: false })).not.toThrow();
  });
});
