import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUTS } from "../src/clothes";
import { RACKS, itemsOn, loadOutfit, lookOn, plainOutfit, randomOutfit, saveOutfit, wardrobeDate, withColor, withItem } from "../src/outfit";

const CHRISTMAS = new Date(2026, 11, 25);
const JANUARY = new Date(2027, 0, 1);
const hats = RACKS.find(({ slot }) => slot === "hat")!;
const tops = RACKS.find(({ slot }) => slot === "top")!;
const coat = tops.items.find(({ season }) => season === "christmas")!;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});

describe("the wardrobe", () => {
  it("can make every item, and starts every rack with a color it has and an item for the whole year", () => {
    for (const { items, colors, color } of RACKS) {
      for (const { id } of items) expect(CUTS).toHaveProperty([id]);
      expect(colors.map(({ value }) => value)).toContain(color);
      expect(items[0].season).toBeUndefined();
    }
    const ids = RACKS.flatMap(({ items }) => items.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has the Christmas clothes in December only", () => {
    expect(itemsOn(hats, new Date(2026, 11, 1))).toHaveLength(2);
    expect(itemsOn(hats, new Date(2026, 11, 31, 23, 59))).toHaveLength(2);
    expect(itemsOn(hats, new Date(2026, 10, 30, 23, 59))).toHaveLength(1);
    expect(itemsOn(hats, JANUARY)).toHaveLength(1);
  });

  it("goes back to the clothes and color from before in January", () => {
    const outfit = withItem(withColor(plainOutfit(), "top", "#7a4fc0"), "top", coat);
    saveOutfit(outfit);
    expect(lookOn(loadOutfit(), CHRISTMAS).top.item).toBe("santa-coat");
    expect(lookOn(loadOutfit(), JANUARY).top).toEqual({ item: "hoodie", color: "#7a4fc0" });
  });

  it("mixes only what is in season, and leaves skin and hair alone", () => {
    const me = withColor(withColor(plainOutfit(), "skin", "#e8b48f"), "hair", "#b9562a");
    const last = () => 0.999;
    expect(lookOn(randomOutfit(me, CHRISTMAS, last), CHRISTMAS).top.item).toBe("santa-coat");
    const january = randomOutfit(me, JANUARY, last);
    expect(january.top.item).toBe("hoodie");
    expect([january.skin, january.hair]).toEqual([me.skin, me.hair]);
  });
});

describe("Lunar New Year", () => {
  const ids = (date: Date) => itemsOn(hats, date).map(({ id }) => id);

  it("has its clothes from two weeks before the day to two weeks after", () => {
    expect(ids(new Date(2027, 0, 22, 23, 59))).not.toContain("lion-head");
    expect(ids(new Date(2027, 0, 23))).toContain("lion-head");
    expect(ids(new Date(2027, 1, 20, 23, 59))).toContain("lion-head");
    expect(ids(new Date(2027, 1, 21))).not.toContain("lion-head");
    expect(ids(new Date(2028, 0, 26))).toContain("lion-head");
  });

  it("goes back to the clothes from before afterwards", () => {
    const jacket = tops.items.find(({ id }) => id === "tang-jacket")!;
    const outfit = withItem(withColor(plainOutfit(), "top", "#3a9d5d"), "top", jacket);
    expect(lookOn(outfit, new Date(2027, 1, 6)).top.item).toBe("tang-jacket");
    expect(lookOn(outfit, new Date(2027, 2, 1)).top).toEqual({ item: "hoodie", color: "#3a9d5d" });
  });

  it("can be tried early on a preview, not on the real site", () => {
    const now = new Date(2027, 0, 2);
    const at = (host: string) => wardrobeDate(`https://${host}/?date=2027-02-06`, now);
    expect(at("localhost:5173")).toEqual(new Date(2027, 1, 6, 12));
    expect(at("type-run-git-branch-me.vercel.app")).toEqual(new Date(2027, 1, 6, 12));
    expect(at("type-run-eight.vercel.app")).toBe(now);
    expect(wardrobeDate("http://localhost/?date=soon", now)).toBe(now);
  });
});

describe("the saved outfit", () => {
  it("keeps the color of the usual clothes when a random pick has none", () => {
    const purple = withColor(plainOutfit(), "top", "#7a4fc0");
    const mixed = randomOutfit(purple, CHRISTMAS, () => 0.999);
    expect(lookOn(mixed, JANUARY).top).toEqual({ item: "hoodie", color: "#7a4fc0" });
  });

  it("is read from storage again once saving works again", () => {
    const setItem = localStorage.setItem;
    localStorage.setItem = () => {
      throw new Error("full");
    };
    saveOutfit(withColor(plainOutfit(), "top", "#ffffff"));
    localStorage.setItem = setItem;
    const green = withColor(plainOutfit(), "top", "#3a9d5d");
    saveOutfit(green);
    expect(loadOutfit()).toEqual(green);
  });

  it("is kept", () => {
    const outfit = withItem(withColor(plainOutfit(), "bag", "#f283b0"), "top", coat);
    saveOutfit(outfit);
    expect(loadOutfit()).toEqual(outfit);
  });

  it("falls back to the first clothes for whatever is broken or gone", () => {
    for (const broken of ["{", "null", "7", '"x"', "[]", '{"top":null,"hat":3}', '{"top":{"item":"cape","color":"red","usual":"santa-coat"}}']) {
      store.set("type-run-outfit", broken);
      expect(loadOutfit()).toEqual(plainOutfit());
    }
  });

  it("lasts until the page is closed when the browser can't store it", async () => {
    vi.stubGlobal("localStorage", undefined);
    vi.resetModules();
    const fresh = await import("../src/outfit");
    const outfit = fresh.withColor(fresh.plainOutfit(), "top", "#2f86dc");
    fresh.saveOutfit(outfit);
    expect(fresh.loadOutfit()).toEqual(outfit);
  });
});
