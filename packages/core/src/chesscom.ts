import type { TimeClass } from './types';

/** The parts of a PubAPI game we use. */
export interface ChessComGame {
  url: string;
  uuid: string;
  pgn?: string;
  time_control: string;
  time_class: TimeClass;
  end_time: number;
  rated: boolean;
  rules: string;
  eco?: string;
  /** chess.com's own accuracy. Present only on games reviewed there. */
  accuracies?: { white: number; black: number };
  white: ChessComPlayer;
  black: ChessComPlayer;
}
export interface ChessComPlayer {
  username: string;
  rating: number;
  result: string;
}

export class ChessComError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ChessComError';
  }
}

export interface ChessComClientOptions {
  fetch?: typeof fetch;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
}

const BASE = 'https://api.chess.com/pub/player';

/**
 * chess.com Published-Data API client. Requests run strictly one at a time and back off on 429.
 *
 * No custom headers on purpose: they trigger a CORS preflight that chess.com answers with 403.
 */
export class ChessComClient {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly fetchFn: typeof fetch;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: ChessComClientOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.maxRetries = options.maxRetries ?? 4;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** Months that contain games, oldest first, as "yyyy/mm". */
  async listMonths(username: string): Promise<string[]> {
    const body = await this.get<{ archives: string[] }>(
      `${BASE}/${encodeURIComponent(username.trim().toLowerCase())}/games/archives`,
    );
    return body.archives.map((url) => url.split('/').slice(-2).join('/')).sort();
  }

  /** Standard-chess games of one month. Variants such as chess960 are left out. */
  async monthGames(username: string, month: string): Promise<ChessComGame[]> {
    const body = await this.get<{ games: ChessComGame[] }>(
      `${BASE}/${encodeURIComponent(username.trim().toLowerCase())}/games/${month}`,
    );
    return body.games.filter((game) => game.rules === 'chess' && Boolean(game.pgn));
  }

  private get<T>(url: string): Promise<T> {
    const run = this.queue.then(() => this.request<T>(url));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async request<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      // Always ask chess.com, but let the browser send its ETag so unchanged months cost nothing.
      const response = await this.fetchFn(url, { cache: 'no-cache' });
      if (response.ok) return (await response.json()) as T;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= this.maxRetries) {
        throw new ChessComError(
          response.status === 404
            ? 'chess.com does not know this player or month.'
            : `chess.com answered with status ${response.status}.`,
          response.status,
        );
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      await this.sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    }
  }
}
