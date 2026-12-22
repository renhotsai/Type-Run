import type { Entry, Submission, Ticket } from "./leaderboardTypes";

const TIMEOUT_MS = 10_000;
/** The server forgets a ticket after 6 hours. */
const TICKET_LIFE_MS = 5 * 3_600_000;
/** Ask for more when this few are left, so a quick restart still finds one. */
const FEW_TICKETS = 1;

export class ServerError extends Error {
  constructor(readonly status: number) {
    super(`Leaderboard answered ${status}`);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new ServerError(response.status);
  return response.json() as Promise<T>;
}

export function fetchTop(board: string): Promise<Entry[]> {
  return call(`/api/scores?board=${encodeURIComponent(board)}`);
}

export function postRun(run: Submission): Promise<Entry[]> {
  return call("/api/scores", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(run),
  });
}

/** Tickets fetched ahead, so a run never waits for the server. */
export class TicketPool {
  private tickets: Array<Ticket & { until: number }> = [];
  private filling = false;

  /** A ticket for the next run, or null when the server is out of reach: that run isn't ranked. */
  take(): Ticket | null {
    this.dropOld();
    const ticket = this.tickets.shift() ?? null;
    this.fill();
    return ticket;
  }

  fill(): void {
    this.dropOld();
    if (this.filling || this.tickets.length > FEW_TICKETS) return;
    this.filling = true;
    call<Ticket[]>("/api/tickets", { method: "POST" })
      .then((tickets) => {
        const until = Date.now() + TICKET_LIFE_MS;
        this.tickets.push(...tickets.map((ticket) => ({ ...ticket, until })));
      })
      .catch(() => {}) // the finish screen says so
      .finally(() => (this.filling = false));
  }

  private dropOld(): void {
    this.tickets = this.tickets.filter((ticket) => ticket.until > Date.now());
  }
}
