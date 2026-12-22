import { neon } from "@neondatabase/serverless";
import { LeaderboardServer } from "./leaderboard.js";

let server: LeaderboardServer | null = null;

/** Run a request on the project's database. 503 tells the game to go on without a leaderboard. */
export async function withServer(handle: (server: LeaderboardServer) => Response | Promise<Response>): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "No database connected" }, { status: 503 });
  try {
    if (!server) {
      const sql = neon(url);
      // The address holds the database password, so it also serves as the secret for the tickets.
      server = new LeaderboardServer((text, params) => sql.query(text, params), process.env.VERCEL_ENV ?? "development", url);
    }
    return await handle(server);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Database out of reach" }, { status: 503 });
  }
}
