const KEY = "type-run-players";

interface Saved {
  last: string;
  /** Name → player id. Friends sharing a computer each keep their own best. */
  ids: Record<string, string>;
}

/** Kept in memory too, for browsers that don't allow storage. */
let saved: Saved | null = null;

function load(): Saved {
  if (saved) return saved;
  saved = { last: "", ids: {} };
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (typeof stored?.last === "string") saved.last = stored.last;
    if (typeof stored?.ids === "object" && stored.ids) saved.ids = { ...stored.ids };
  } catch {
    // start fresh
  }
  return saved;
}

export function lastName(): string {
  return load().last;
}

/** The id of the player with this name in this browser, and remember the name for next time. */
export function playerId(name: string): string {
  const players = load();
  if (!Object.hasOwn(players.ids, name)) players.ids[name] = crypto.randomUUID();
  players.last = name;
  try {
    localStorage.setItem(KEY, JSON.stringify(players));
  } catch {
    // only for this visit then
  }
  return players.ids[name];
}
