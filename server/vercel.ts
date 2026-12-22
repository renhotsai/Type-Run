import { neon } from "@neondatabase/serverless";
import { LeaderboardServer } from "./leaderboard.js";

let server: LeaderboardServer | null = null;

/** Run a request on the project's database. 503 tells the game to go on without a leaderboard. */
export async function withServer(handle: (server: LeaderboardServer) => Promise<Response>): Promise<Response> {
  const url = process.env.DATABASE_URL;
  if (!url) return Response.json({ error: "No database connected" }, { status: 503 });
  try {
    if (!server) {
      const sql = neon(url);
      server = new LeaderboardServer((text, params) => sql.query(text, params), process.env.VERCEL_ENV ?? "development");
    }
    return await handle(server);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Database out of reach" }, { status: 503 });
  }
}
