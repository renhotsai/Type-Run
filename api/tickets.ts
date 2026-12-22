import { withServer } from "../server/vercel.js";

export function POST(): Promise<Response> {
  return withServer((server) => server.postTickets());
}
