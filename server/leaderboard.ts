import { RULES_VERSION, costOf, isBoard, replay } from "../src/replay.js";
import type { KeyPress } from "../src/game.js";
import { TOP_SIZE, cleanName, type Entry, type Submission, type Ticket } from "../src/leaderboardTypes.js";

export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

const TICKETS_PER_REQUEST = 3;
/** More than any run needs, see SCORE_MAP_LENGTH and the longest article. */
const MAX_KEYS = 5000;
const MAX_BODY_LENGTH = 300_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tickets (
    id uuid PRIMARY KEY,
    seed bigint NOT NULL,
    issued_at timestamptz NOT NULL DEFAULT now()
  )`,
  // cost: what the run is ranked by, less is better (see costOf).
  `CREATE TABLE IF NOT EXISTS scores (
    env text NOT NULL,
    board text NOT NULL,
    rules int NOT NULL,
    player uuid NOT NULL,
    name text NOT NULL,
    cost int NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (env, board, rules, player)
  )`,
];

/** The leaderboard on any Postgres. `env` keeps the results of previews apart from the real ones. */
export class LeaderboardServer {
  private ready: Promise<void> | null = null;

  constructor(
    private query: Query,
    private env: string,
  ) {}

  /** POST /api/tickets */
  async postTickets(): Promise<Response> {
    await this.prepare();
    const seeds = crypto.getRandomValues(new Uint32Array(TICKETS_PER_REQUEST));
    const tickets: Ticket[] = [...seeds].map((seed) => ({ id: crypto.randomUUID(), seed }));
    await this.query("DELETE FROM tickets WHERE issued_at < now() - interval '6 hours'");
    await this.query("INSERT INTO tickets (id, seed) SELECT * FROM unnest($1::uuid[], $2::bigint[])", [
      tickets.map((t) => t.id),
      tickets.map((t) => t.seed),
    ]);
    return json(tickets, 200);
  }

  /** GET /api/scores?board= */
  async getScores(request: Request): Promise<Response> {
    const board = new URL(request.url).searchParams.get("board") ?? "";
    if (!isBoard(board)) return json({ error: "Unknown board" }, 400);
    await this.prepare();
    // Shared by everyone for a few seconds, so a busy board doesn't mean a busy database.
    return json(await this.top(board, null), 200, "public, s-maxage=5, stale-while-revalidate=30");
  }

  /** POST /api/scores: play the run again, and keep it when it is the player's best. */
  async postScore(request: Request): Promise<Response> {
    const submission = readSubmission(await request.text());
    if (!submission) return json({ error: "Not a run" }, 400);
    const { board, ticket, player, name, log } = submission;

    await this.prepare();
    const [issued] = await this.query("SELECT seed FROM tickets WHERE id = $1", [ticket]);
    if (!issued) return json({ error: "Ticket used or expired" }, 409);
    const game = replay(board, Number(issued.seed), log);
    if (!game) return json({ error: "The keys don't make this run" }, 422);

    // One statement, so a ticket is used up exactly when its run is saved.
    const saved = await this.query(
      `WITH used AS (DELETE FROM tickets WHERE id = $1 RETURNING id)
       INSERT INTO scores (env, board, rules, player, name, cost)
       SELECT $2::text, $3::text, $4::int, $5::uuid, $6::text, $7::int FROM used
       ON CONFLICT (env, board, rules, player) DO UPDATE SET
         name = excluded.name,
         cost = least(scores.cost, excluded.cost),
         created_at = CASE WHEN excluded.cost < scores.cost THEN now() ELSE scores.created_at END
       RETURNING cost`,
      [ticket, this.env, board, RULES_VERSION, player, name, costOf(board, game)],
    );
    if (!saved.length) return json({ error: "Ticket used or expired" }, 409);
    return json(await this.top(board, player), 200);
  }

  /** The best ones, and the given player wherever they are. Earlier wins a tie. */
  private async top(board: string, player: string | null): Promise<Entry[]> {
    const rows = await this.query(
      `SELECT * FROM (
         SELECT (row_number() OVER (ORDER BY cost, created_at, player))::int AS rank, name, cost,
           coalesce(player = $4::uuid, false) AS you
         FROM scores WHERE env = $1 AND board = $2 AND rules = $3
       ) AS ranked
       WHERE rank <= $5::int OR you ORDER BY rank`,
      [this.env, board, RULES_VERSION, player, TOP_SIZE],
    );
    return rows as unknown as Entry[];
  }

  private prepare(): Promise<void> {
    this.ready ??= (async () => {
      for (const statement of SCHEMA) await this.query(statement);
    })().catch((error) => {
      this.ready = null; // try again on the next request
      throw error;
    });
    return this.ready;
  }
}

/** Nothing in it can be trusted, so everything is checked. */
function readSubmission(body: string): Submission | null {
  if (body.length > MAX_BODY_LENGTH) return null;
  let data: Partial<Record<keyof Submission, unknown>> | null;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const { board, ticket, player, name, log } = data;
  if (typeof board !== "string" || !isBoard(board)) return null;
  if (typeof ticket !== "string" || !UUID.test(ticket)) return null;
  if (typeof player !== "string" || !UUID.test(player)) return null;
  const cleaned = typeof name === "string" ? cleanName(name) : null;
  if (cleaned === null) return null;
  if (!Array.isArray(log) || log.length > MAX_KEYS || !log.every(isKeyPress)) return null;
  return { board, ticket, player, name: cleaned, log };
}

function isKeyPress(value: unknown): value is KeyPress {
  if (typeof value !== "object" || value === null) return false;
  const { key, at } = value as Partial<Record<keyof KeyPress, unknown>>;
  // An hour at most, which also keeps the result within the column.
  return typeof key === "string" && /^[A-Z ,.]$/.test(key) && Number.isInteger(at) && (at as number) >= 0 && (at as number) <= 3_600_000;
}

function json(data: unknown, status: number, cache = "no-store"): Response {
  return Response.json(data, { status, headers: { "Cache-Control": cache } });
}
