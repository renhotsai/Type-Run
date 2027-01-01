const KEY = "type-run-outfit";

export type Slot = "hat" | "top" | "pants" | "shoes" | "bag" | "skin" | "hair";

export interface Color {
  name: string;
  value: string;
}

export type Season = "christmas" | "lunar-new-year";

export interface Item {
  id: string;
  name: string;
  /** Comes in the colors of its slot. The others have their own. */
  dyed?: boolean;
  /** Only there at that time of the year. */
  season?: Season;
}

interface Rack {
  slot: Slot;
  name: string;
  /** What everybody starts with comes first. */
  items: readonly [Item, ...Item[]];
  colors: readonly Color[];
  /** The one to start with. */
  color: string;
}

const DYES: readonly Color[] = [
  { name: "Red", value: "#e23d3d" },
  { name: "Orange", value: "#f2a51f" },
  { name: "Green", value: "#3a9d5d" },
  { name: "Blue", value: "#2f86dc" },
  { name: "Navy", value: "#26345c" },
  { name: "Purple", value: "#7a4fc0" },
  { name: "Pink", value: "#f283b0" },
  { name: "White", value: "#ffffff" },
];
const SKINS: readonly Color[] = [
  { name: "Porcelain", value: "#f6d3bd" },
  { name: "Sand", value: "#e8b48f" },
  { name: "Honey", value: "#c98d62" },
  { name: "Chestnut", value: "#8d5a3b" },
  { name: "Cocoa", value: "#66402b" },
  { name: "Espresso", value: "#432a20" },
];
const HAIR_COLORS: readonly Color[] = [
  { name: "Black", value: "#23202e" },
  { name: "Brown", value: "#5b3a29" },
  { name: "Ginger", value: "#b9562a" },
  { name: "Blonde", value: "#dcb35e" },
  { name: "Silver", value: "#b9bdc9" },
  { name: "Blue", value: "#3f7fd0" },
  { name: "Green", value: "#4aa873" },
  { name: "Pink", value: "#e87aa8" },
];

/** Everything there is to wear, in the order of the wardrobe. */
export const RACKS: readonly Rack[] = [
  { slot: "hat", name: "Hat", items: [{ id: "none", name: "No hat" }, { id: "santa-hat", name: "Santa hat", season: "christmas" }, { id: "lion-head", name: "Lion dance head", season: "lunar-new-year" }], colors: DYES, color: "#e23d3d" },
  { slot: "top", name: "Top", items: [{ id: "hoodie", name: "Hoodie", dyed: true }, { id: "santa-coat", name: "Santa coat", season: "christmas" }, { id: "tang-jacket", name: "Tang jacket", season: "lunar-new-year" }], colors: DYES, color: "#e23d3d" },
  { slot: "pants", name: "Pants", items: [{ id: "joggers", name: "Joggers", dyed: true }, { id: "santa-pants", name: "Santa pants", season: "christmas" }, { id: "lantern-pants", name: "Lantern pants", season: "lunar-new-year" }], colors: DYES, color: "#26345c" },
  { slot: "shoes", name: "Shoes", items: [{ id: "sneakers", name: "Sneakers", dyed: true }, { id: "santa-boots", name: "Snow boots", season: "christmas" }, { id: "kungfu-shoes", name: "Kung fu shoes", season: "lunar-new-year" }], colors: DYES, color: "#ffffff" },
  { slot: "bag", name: "Bag", items: [{ id: "backpack", name: "Backpack", dyed: true }, { id: "gift-sack", name: "Sack of gifts", season: "christmas" }, { id: "red-envelope", name: "Red envelope", season: "lunar-new-year" }], colors: DYES, color: "#f2a51f" },
  { slot: "skin", name: "Skin", items: [{ id: "skin", name: "Skin", dyed: true }], colors: SKINS, color: "#8d5a3b" },
  { slot: "hair", name: "Hair", items: [{ id: "short", name: "Short", dyed: true }], colors: HAIR_COLORS, color: "#23202e" },
];

export interface Choice {
  item: string;
  /** Kept while the item has colors of its own, for the next one that doesn't. */
  color: string;
  /** What to go back to when the item is out of season. */
  usual: string;
}

/** What the player picked, whatever the season. */
export type Outfit = Record<Slot, Choice>;

/** What the runner wears. */
export type Look = Record<Slot, { item: string; color: string }>;

const forEachRack = <T>(make: (rack: Rack) => T) => Object.fromEntries(RACKS.map((rack) => [rack.slot, make(rack)])) as Record<Slot, T>;

export function plainOutfit(): Outfit {
  return forEachRack(({ items: [{ id }], color }) => ({ item: id, color, usual: id }));
}

/** New Year's day of the lunar calendar, as [year, month, day]. Add years before they run out. */
const LUNAR_NEW_YEARS: ReadonlyArray<readonly [number, number, number]> = [
  [2027, 2, 6],
  [2028, 1, 26],
  [2029, 2, 13],
  [2030, 2, 3],
  [2031, 1, 23],
  [2032, 2, 11],
  [2033, 1, 31],
  [2034, 2, 19],
  [2035, 2, 8],
  [2036, 1, 28],
];
/** Two weeks before the day, and up to the Lantern Festival two weeks after it. */
const LUNAR_DAYS = 14;

const SEASONS: Record<Season, (date: Date) => boolean> = {
  christmas: (date) => date.getMonth() === 11,
  "lunar-new-year": (date) =>
    LUNAR_NEW_YEARS.some(([year, month, day]) => {
      const from = new Date(year, month - 1, day - LUNAR_DAYS);
      const until = new Date(year, month - 1, day + LUNAR_DAYS + 1); // the start of the day after
      return date >= from && date < until;
    }),
};

function inSeason({ season }: Item, date: Date): boolean {
  return !season || SEASONS[season](date);
}

/**
 * The day that decides what hangs in the wardrobe. On a developer's computer and on
 * preview deployments `?date=2027-02-06` in the address picks another one, to try
 * clothes before their time.
 */
export function wardrobeDate(address: string, now = new Date()): Date {
  const { hostname, searchParams } = new URL(address);
  if (hostname !== "localhost" && !hostname.includes("-git-")) return now;
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(searchParams.get("date") ?? "") ?? [];
  return year ? new Date(Number(year), Number(month) - 1, Number(day), 12) : now;
}

/** What hangs on a rack on this day. */
export function itemsOn({ items }: Rack, date: Date): Item[] {
  return items.filter((item) => inSeason(item, date));
}

/** Clothes that are out of season make place for what was worn before them, and are back the next time. */
export function lookOn(outfit: Outfit, date: Date): Look {
  return forEachRack((rack) => {
    const { item, color, usual } = outfit[rack.slot];
    return { item: itemsOn(rack, date).some(({ id }) => id === item) ? item : usual, color };
  });
}

export function withItem(outfit: Outfit, slot: Slot, item: Item): Outfit {
  const { color, usual } = outfit[slot];
  return { ...outfit, [slot]: { item: item.id, color, usual: item.season ? usual : item.id } };
}

export function withColor(outfit: Outfit, slot: Slot, color: string): Outfit {
  return { ...outfit, [slot]: { ...outfit[slot], color } };
}

/** Any clothes of this day in any color. The person in them stays the same. */
export function randomOutfit(outfit: Outfit, date: Date, random = Math.random): Outfit {
  const any = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  return RACKS.filter(({ slot }) => slot !== "skin" && slot !== "hair").reduce((mixed, rack) => {
    const item = any(itemsOn(rack, date));
    const dressed = withItem(mixed, rack.slot, item);
    // The color under clothes without one is what the player comes back to.
    return item.dyed ? withColor(dressed, rack.slot, any(rack.colors).value) : dressed;
  }, outfit);
}

/** For browsers that don't allow storage. */
let unsaved: Outfit | null = null;

/** What was saved, with the first clothes in place of anything that isn't there (any more). */
export function loadOutfit(): Outfit {
  if (unsaved) return unsaved;
  let saved: Partial<Record<Slot, Partial<Choice> | null>> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    // start fresh
  }
  const plain = plainOutfit();
  return forEachRack(({ slot, items, colors }) => {
    const { item, color, usual } = saved?.[slot] ?? {};
    const kept = items.find(({ id, season }) => id === usual && !season)?.id ?? plain[slot].usual;
    return {
      item: items.find(({ id }) => id === item)?.id ?? kept,
      color: colors.find(({ value }) => value === color)?.value ?? plain[slot].color,
      usual: kept,
    };
  });
}

export function saveOutfit(outfit: Outfit): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(outfit));
    unsaved = null;
  } catch {
    unsaved = outfit;
  }
}
