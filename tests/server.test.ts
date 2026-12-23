import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LeaderboardServer } from "../server/leaderboard";
import { ArticleCourse } from "../src/articleCourse";
import { ARTICLES } from "../src/articles";
import { Game } from "../src/game";
import { PLAYER_HEADER, cleanName, type Entry, type Ticket } from "../src/leaderboardTypes";
import { playThrough } from "./runner";

const BOARD = "keys";
const TEXT = ARTICLES.find((a) => a.id === BOARD)!.text;
const db = new PGlite();
const query = async (text: string, params?: unknown[]) => (await db.query<Record<string, unknown>>(text, params)).rows;
const server = new LeaderboardServer(query, "test", "secret");

const ticket = async (from = server, at?: number) => ((await from.postTickets(at).json()) as Ticket[])[0];
const logFor = (seed: number, msPerKey: number) => {
  const game = new Game(new ArticleCourse(TEXT, seed), () => 0);
  playThrough(game, msPerKey);
  return game.log;
};
const post = (body: unknown, to = server) =>
  to.postScore(new Request("http://x/api/scores", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const top = async (board = BOARD, from = server, player?: string) =>
  from.getScores(new Request(`http://x/api/scores?board=${board}`, { headers: player ? { [PLAYER_HEADER]: player } : {} }));

async function play(player: string, name: string, msPerKey: number, to = server) {
  const { id, seed } = await ticket(to);
  return post({ board: BOARD, ticket: id, player, name, log: logFor(seed, msPerKey) }, to);
}

beforeAll(async () => void (await top()));
beforeEach(async () => void (await db.exec("DELETE FROM scores; DELETE FROM used_tickets")));

describe("leaderboard server", () => {
  it("ranks what the keys come to, and tells only the player which entry is theirs", async () => {
    const [ann, bob] = [crypto.randomUUID(), crypto.randomUUID()];
    await play(ann, "Ann", 200);
    const response = await play(bob, "Bob", 100);
    expect(response.status).toBe(200);
    const entries = (await response.json()) as Entry[];
    expect(entries.map(({ rank, name, you }) => [rank, name, you])).toEqual([[1, "Bob", true], [2, "Ann", false]]);
    expect(entries[0].cost).toBe(logFor(1, 100).at(-1)!.at);
    const all = await (await top()).text();
    expect(JSON.parse(all).map((e: Entry) => e.you)).toEqual([false, false]);
    expect(all).not.toContain(ann);
  });

  it("keeps only the best run of a player", async () => {
    const player = crypto.randomUUID();
    await play(player, "Ann", 100);
    const [best] = (await (await play(player, "Ann", 300)).json()) as Entry[];
    const [better] = (await (await play(player, "Ann", 80)).json()) as Entry[];
    expect(better.cost).toBeLessThan(best.cost);
    expect(((await (await top()).json()) as Entry[]).length).toBe(1);
  });

  it("shows ten, and the player's own place below them", async () => {
    for (let i = 0; i < 11; i++) await play(crypto.randomUUID(), `P${i}`, 100 + i);
    const entries = (await (await play(crypto.randomUUID(), "Last", 500)).json()) as Entry[];
    expect(entries.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]);
    expect(((await (await top()).json()) as Entry[]).length).toBe(10);
  });

  it("finds the player who asks for a board, and takes nothing else for one", async () => {
    const player = crypto.randomUUID();
    await play(player, "Ann", 100);
    const yours = async (id: string) => ((await (await top(BOARD, server, id)).json()) as Entry[]).map((e) => e.you);
    expect(await yours(player)).toEqual([true]);
    expect(await yours(crypto.randomUUID())).toEqual([false]);
    expect(await yours("' OR 1=1")).toEqual([false]);
  });

  it("takes a ticket once, and only one it gave out", async () => {
    const { id, seed } = await ticket();
    const run = { board: BOARD, ticket: id, player: crypto.randomUUID(), name: "Ann", log: logFor(seed, 100) };
    const statuses = (await Promise.all([post(run), post(run)])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect((await post(run)).status).toBe(409);
  });

  it("refuses a changed log, and keeps the ticket", async () => {
    const { id, seed } = await ticket();
    const log = logFor(seed, 100);
    const run = { board: BOARD, ticket: id, player: crypto.randomUUID(), name: "Ann", log };
    expect((await post({ ...run, log: log.slice(1) })).status).toBe(422);
    expect((await post({ ...run, board: "rain" })).status).toBe(422);
    expect((await post(run)).status).toBe(200);
  });

  it("refuses anything that isn't a submission", async () => {
    const good = { board: BOARD, ticket: (await ticket()).id, player: crypto.randomUUID(), name: "Ann", log: [{ key: "A", at: 0 }] };
    const bad: unknown[] = [
      "{", "null", "[]", { ...good, board: "x" }, { ...good, ticket: "1" }, { ...good, player: 5 }, { ...good, name: " " },
      { ...good, name: "a".repeat(13) }, { ...good, log: "A" }, { ...good, log: [null] }, { ...good, log: [{ key: "AB", at: 0 }] },
      { ...good, log: [{ key: "A", at: 0.5 }] }, { ...good, log: [{ key: "A", at: -1 }] }, { ...good, log: [{ key: "A", at: 1e12 }] },
    ];
    for (const body of bad) expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    expect((await top("x")).status).toBe(400);
  });

  it("keeps previews apart from the real board", async () => {
    await play(crypto.randomUUID(), "Tester", 100, new LeaderboardServer(query, "preview", "secret"));
    expect(await (await top()).json()).toEqual([]);
  });

  it("takes only tickets it signed, unchanged and not too old", async () => {
    const run = (t: Ticket) => ({ board: BOARD, ticket: t.id, player: crypto.randomUUID(), name: "Ann", log: logFor(t.seed, 100) });
    const good = await ticket();
    const [id, seed, at, signature] = good.id.split(".");
    expect((await post(run({ ...good, id: [id, Number(seed) + 1, at, signature].join(".") }))).status).toBe(409);
    expect((await post(run({ ...good, id: [crypto.randomUUID(), seed, at, signature].join(".") }))).status).toBe(409);
    expect((await post(run(await ticket(server, Date.now() - 7 * 3_600_000)))).status).toBe(409);
    expect((await post(run(await ticket(new LeaderboardServer(query, "preview", "secret"))))).status).toBe(409);
    expect((await post(run(await ticket(new LeaderboardServer(query, "test", "guess"))))).status).toBe(409);
    expect((await post(run(good))).status).toBe(200);
  });

  it("forgets used tickets once they are too old to be used again", async () => {
    await play(crypto.randomUUID(), "Ann", 100);
    await db.exec("UPDATE used_tickets SET used_at = now() - interval '7 hours'");
    await play(crypto.randomUUID(), "Bob", 100);
    expect((await db.query("SELECT 1 FROM used_tickets")).rows.length).toBe(1);
  });
});

describe("cleanName", () => {
  it("tidies spaces and drops invisible characters", () => {
    expect(cleanName("  Big \n Bob\u200b\u202e ")).toBe("Big Bob");
    expect(cleanName("小明")).toBe("小明");
    expect(cleanName("\u200b")).toBeNull();
    expect(cleanName("\u3164")).toBeNull();
    expect(cleanName("🏃".repeat(12))).not.toBeNull();
    expect(cleanName("🏃".repeat(13))).toBeNull();
  });
});
