import { beforeEach, describe, expect, it, vi } from "vitest";
import { lastName, playerId } from "../src/player";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});

describe("players of this browser", () => {
  it("keeps one id per name and remembers the last name", () => {
    const ann = playerId("Ann");
    expect(playerId("Bob")).not.toBe(ann);
    expect(playerId("Ann")).toBe(ann);
    expect(lastName()).toBe("Ann");
  });

  it("takes any name, also after a reload", () => {
    for (const name of ["__proto__", "constructor", "toString"]) {
      const id = playerId(name);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(playerId(name)).toBe(id);
    }
  });

  it("starts fresh when the saved data is broken", () => {
    store.set("type-run-players", "{");
    expect(lastName()).toBe("");
    store.set("type-run-players", '{"ids":null}');
    expect(playerId("Ann")).toMatch(/^[0-9a-f-]{36}$/);
  });
});
