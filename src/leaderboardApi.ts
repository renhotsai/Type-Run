import { PLAYER_HEADER, TICKET_LIFE_MS, type Entry, type Submission, type Ticket } from "./leaderboardTypes";
import { lastPlayerId } from "./player";

const TIMEOUT_MS = 10_000;
/** Don't start a run on a ticket with less than this left. */
const TICKET_SPARE_MS = 3_600_000;
/** How long the start of a run may wait for a ticket. */
const MAX_WAIT_MS = 3000;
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
  const player = lastPlayerId();
  return call(`/api/scores?board=${encodeURIComponent(board)}`, { headers: player ? { [PLAYER_HEADER]: player } : {} });
}

export function postRun(run: Submission): Promise<Entry[]> {
  return call("/api/scores", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(run),
  });
}

/** Tickets fetched ahead, so a run hardly ever waits for the server. */
export class TicketPool {
  private tickets: Array<Ticket & { until: number }> = [];
  private filling: Promise<void> | null = null;

  /** A ticket for the next run, or null when the server is out of reach: that run isn't ranked. */
  take(): Ticket | null {
    this.dropOld();
    const ticket = this.tickets.shift() ?? null;
    this.fill();
    return ticket;
  }

  /** Resolves when there is a ticket to take, or when it's no use to wait any longer. */
  async ready(): Promise<void> {
    this.fill();
    if (this.tickets.length || !this.filling) return;
    await Promise.race([this.filling, new Promise((resolve) => setTimeout(resolve, MAX_WAIT_MS))]);
  }

  fill(): void {
    this.dropOld();
    if (this.filling || this.tickets.length > FEW_TICKETS) return;
    this.filling = call<Ticket[]>("/api/tickets", { method: "POST" })
      .then((tickets) => {
        const until = Date.now() + TICKET_LIFE_MS - TICKET_SPARE_MS;
        this.tickets.push(...tickets.map((ticket) => ({ ...ticket, until })));
      })
      .catch(() => {}) // the finish screen says so
      .finally(() => (this.filling = null));
  }

  private dropOld(): void {
    this.tickets = this.tickets.filter((ticket) => ticket.until > Date.now());
  }
}
