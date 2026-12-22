import { withServer } from "../server/vercel.js";

export function GET(request: Request): Promise<Response> {
  return withServer((server) => server.getScores(request));
}

export function POST(request: Request): Promise<Response> {
  return withServer((server) => server.postScore(request));
}
