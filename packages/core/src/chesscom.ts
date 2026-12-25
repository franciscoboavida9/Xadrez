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

type Job = () => Promise<void>;

export interface ChessComClientOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Longest wait for one answer, body included. */
  timeoutMs?: number;
}

const BASE = 'https://api.chess.com/pub/player';
const MAX_RETRIES = 4;
/** Longest wait chess.com can ask for before the request fails instead, in seconds. */
const MAX_RETRY_AFTER = 60;
const player = (username: string) => `${BASE}/${encodeURIComponent(username.trim().toLowerCase())}`;

/** What a player's public profile says about them, as far as the app uses it. */
export interface ChessComProfile {
  avatar: string | null;
  /** Country code, e.g. "PT". */
  country: string | null;
}

/**
 * chess.com Published-Data API client. Requests run strictly one at a time and back off on 429.
 *
 * No custom headers on purpose: they trigger a CORS preflight that chess.com answers with 403.
 */
export class ChessComClient {
  private readonly waiting: { games: Job[]; profiles: Job[] } = { games: [], profiles: [] };
  private busy = false;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;

  constructor(options: ChessComClientOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.timeoutMs = options.timeoutMs ?? 120_000;
  }

  /** Months that contain games, oldest first, as "yyyy/mm". */
  async listMonths(username: string): Promise<string[]> {
    const body = await this.get<{ archives: string[] }>(`${player(username)}/games/archives`);
    return body.archives.map((url) => url.split('/').slice(-2).join('/')).sort();
  }

  /** Standard-chess games of one month. Variants such as chess960 are left out. */
  async monthGames(username: string, month: string): Promise<ChessComGame[]> {
    const body = await this.get<{ games: ChessComGame[] }>(`${player(username)}/games/${month}`);
    return body.games.filter((game) => game.rules === 'chess' && Boolean(game.pgn));
  }

  /**
   * Avatar and country of a player; both null for a player chess.com does not know. Game downloads
   * that are waiting go first.
   */
  async profile(username: string): Promise<ChessComProfile> {
    try {
      const body = await this.get<{ avatar?: string; country?: string }>(
        player(username),
        'profiles',
      );
      return { avatar: body.avatar ?? null, country: body.country?.split('/').pop() ?? null };
    } catch (error) {
      if (error instanceof ChessComError && error.status === 404)
        return { avatar: null, country: null };
      throw error;
    }
  }

  private get<T>(url: string, kind: 'games' | 'profiles' = 'games'): Promise<T> {
    return new Promise((resolve, reject) => {
      this.waiting[kind].push(() => this.request<T>(url).then(resolve, reject));
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { games, profiles } = this.waiting;
    for (let job; (job = games.shift() ?? profiles.shift());) await job();
    this.busy = false;
  }

  private async request<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      // Always ask chess.com, but let the browser send its ETag so unchanged months cost nothing.
      // A request that never ends would hold up the whole queue. The limit is generous because a
      // busy player's month is several MB on a slow phone, and a timeout is not retried.
      const signal = AbortSignal.timeout(this.timeoutMs);
      const response = await this.fetchFn(url, { cache: 'no-cache', signal }).catch(timedOut);
      if (response.ok) return (await response.json().catch(timedOut)) as T;
      const retryable = response.status === 429 || response.status >= 500;
      const retryAfter = Number(response.headers.get('retry-after'));
      if (!retryable || attempt >= MAX_RETRIES || retryAfter > MAX_RETRY_AFTER) {
        throw new ChessComError(
          response.status === 404
            ? 'chess.com does not know this player or month.'
            : `chess.com answered with status ${response.status}.`,
          response.status,
        );
      }
      await this.sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    }
  }
}

function timedOut(error: unknown): never {
  if (error instanceof DOMException && error.name === 'TimeoutError')
    throw new ChessComError('chess.com did not answer in time.', 0);
  throw error;
}
