const KEY = "type-run-players";

interface Saved {
  last: string;
  /** Name → player id. Friends sharing a computer each keep their own best. */
  ids: Record<string, string>;
}

/** For browsers that don't allow storage. */
let unsaved: Saved | null = null;

/** Read every time, since another tab can have added a name. */
function load(): Saved {
  if (unsaved) return unsaved;
  const saved: Saved = { last: "", ids: Object.create(null) }; // no prototype, so any name is just a name
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    if (typeof stored?.last === "string") saved.last = stored.last;
    if (typeof stored?.ids === "object") Object.assign(saved.ids, stored.ids);
  } catch {
    // start fresh
  }
  return saved;
}

export function lastName(): string {
  return load().last;
}

/** The id of the player who posted last, or null when nobody did yet. */
export function lastPlayerId(): string | null {
  const { last, ids } = load();
  return ids[last] ?? null;
}

/** The id of the player with this name in this browser, and remember the name for next time. */
export function playerId(name: string): string {
  const players = load();
  players.ids[name] ??= crypto.randomUUID();
  players.last = name;
  try {
    localStorage.setItem(KEY, JSON.stringify(players));
  } catch {
    unsaved = players;
  }
  return players.ids[name];
}
