const KEY = "type-run-outfit";

export type Slot = "hat" | "top" | "pants" | "shoes" | "bag" | "skin" | "hair";

export interface Color {
  name: string;
  value: string;
}

export interface Item {
  id: string;
  name: string;
  /** Comes in the colors of its slot. The others have their own. */
  dyed?: boolean;
  /** Only there in December. */
  christmas?: boolean;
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
  { slot: "hat", name: "Hat", items: [{ id: "none", name: "No hat" }, { id: "santa-hat", name: "Santa hat", christmas: true }], colors: DYES, color: "#e23d3d" },
  { slot: "top", name: "Top", items: [{ id: "hoodie", name: "Hoodie", dyed: true }, { id: "santa-coat", name: "Santa coat", christmas: true }], colors: DYES, color: "#e23d3d" },
  { slot: "pants", name: "Pants", items: [{ id: "joggers", name: "Joggers", dyed: true }, { id: "santa-pants", name: "Santa pants", christmas: true }], colors: DYES, color: "#26345c" },
  { slot: "shoes", name: "Shoes", items: [{ id: "sneakers", name: "Sneakers", dyed: true }, { id: "santa-boots", name: "Snow boots", christmas: true }], colors: DYES, color: "#ffffff" },
  { slot: "bag", name: "Bag", items: [{ id: "backpack", name: "Backpack", dyed: true }, { id: "gift-sack", name: "Sack of gifts", christmas: true }], colors: DYES, color: "#f2a51f" },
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

function inSeason({ christmas }: Item, date: Date): boolean {
  return !christmas || date.getMonth() === 11;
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
  return { ...outfit, [slot]: { item: item.id, color, usual: item.christmas ? usual : item.id } };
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
    const kept = items.find(({ id, christmas }) => id === usual && !christmas)?.id ?? plain[slot].usual;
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
