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

  /** chess.com has had enough: ask for nothing that can wait. */
  get refused(): boolean {
    return this.status === 403 || this.status === 429;
  }
}

interface Job {
  run: () => Promise<void>;
  drop: (error: Error) => void;
}

export interface ChessComClientOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Longest wait for one answer, body included. */
  timeoutMs?: number;
}

const BASE = 'https://api.chess.com/pub/player';
const MAX_RETRIES = 4;
/** Pictures get this long, because games may be waiting behind them. */
const PROFILE_TIMEOUT_MS = 10_000;
/** The archive of a time control can be several MB, and is only a third place to look. */
const ARCHIVE_TIMEOUT_MS = 30_000;
/** Longest wait chess.com can ask for before the request fails instead, in seconds. */
const MAX_RETRY_AFTER = 60;
const player = (username: string) => `${BASE}/${encodeURIComponent(username.trim().toLowerCase())}`;

/** An answer, and when chess.com made it, in milliseconds. Null if it does not say. */
export interface Dated<T> {
  body: T;
  built: number | null;
}

interface Answer<T> extends Dated<T> {
  /** When its content last changed, in milliseconds. */
  modified: number | null;
}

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
    const { body } = await this.get<{ archives: string[] }>(`${player(username)}/games/archives`);
    return body.archives.map((url) => url.split('/').slice(-2).join('/')).sort();
  }

  /** Standard-chess games of one month. Variants such as chess960 are left out. */
  async monthGames(username: string, month: string): Promise<Dated<ChessComGame[]>> {
    const { body, built } = await this.get<{ games: ChessComGame[] }>(
      `${player(username)}/games/${month}`,
    );
    return { body: body.games.filter((game) => game.rules === 'chess' && game.pgn), built };
  }

  /** The PGN of all games of one month, variants included. chess.com makes it apart from the list. */
  monthPgn(username: string, month: string): Promise<Dated<string>> {
    return this.get(`${player(username)}/games/${month}/pgn`, {
      retries: 0,
      read: (answer) => answer.text(),
    });
  }

  /**
   * All live games of one time control ("180+2"), of every month. Also made apart from the others.
   * These have no `uuid`, but their PGN has it.
   */
  async archive(
    username: string,
    timeControl: string,
  ): Promise<Dated<Pick<ChessComGame, 'pgn' | 'end_time'>[]>> {
    const [base, increment = '0'] = timeControl.split('+');
    const { body, modified } = await this.get<{ games: ChessComGame[] }>(
      `${player(username)}/games/live/${base}/${increment}`,
      { retries: 0, timeoutMs: ARCHIVE_TIMEOUT_MS },
    );
    // chess.com confirms an old one with a new `Expires`.
    return { body: body.games, built: modified };
  }

  /**
   * Avatar and country of a player; both null for a player chess.com does not know. Game downloads
   * that are waiting go first.
   */
  async profile(username: string): Promise<ChessComProfile> {
    try {
      const { body } = await this.get<{ avatar?: string; country?: string }>(
        player(username),
        // Nobody waits for a second try.
        { kind: 'profiles', retries: 0, timeoutMs: PROFILE_TIMEOUT_MS },
      );
      return { avatar: body.avatar ?? null, country: body.country?.split('/').pop() ?? null };
    } catch (error) {
      if (error instanceof ChessComError && error.status === 404)
        return { avatar: null, country: null };
      throw error;
    }
  }

  private get<T>(
    url: string,
    {
      kind = 'games',
      retries = MAX_RETRIES,
      timeoutMs = this.timeoutMs,
      read = (answer) => answer.json() as Promise<T>,
    }: {
      kind?: 'games' | 'profiles';
      retries?: number;
      timeoutMs?: number;
      read?: (answer: Response) => Promise<T>;
    } = {},
  ): Promise<Answer<T>> {
    return new Promise((resolve, reject) => {
      this.waiting[kind].push({
        run: () =>
          this.request(url, retries, Math.min(this.timeoutMs, timeoutMs), read).then(
            resolve,
            reject,
          ),
        drop: reject,
      });
      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { games, profiles } = this.waiting;
    for (let job; (job = games.shift() ?? profiles.shift());) await job.run();
    this.busy = false;
  }

  private async request<T>(
    url: string,
    retries: number,
    timeoutMs: number,
    read: (answer: Response) => Promise<T>,
  ): Promise<Answer<T>> {
    for (let attempt = 0; ; attempt++) {
      // Always ask chess.com, but let the browser send its ETag so unchanged months cost nothing.
      // A request that never ends would hold up the whole queue. The limit is generous because a
      // busy player's month is several MB on a slow phone, and a timeout is not retried.
      const signal = AbortSignal.timeout(timeoutMs);
      const response = await this.fetchFn(url, { cache: 'no-cache', signal }).catch(timedOut);
      if (response.ok) {
        const modified = modifiedAt(response);
        const built = expiresAt(response) ?? modified;
        return { body: await read(response).catch(timedOut), built, modified };
      }
      const retryable = response.status === 429 || response.status >= 500;
      const retryAfter = Number(response.headers.get('retry-after'));
      if (!retryable || attempt >= retries || retryAfter > MAX_RETRY_AFTER) {
        const error = new ChessComError(
          response.status === 404
            ? 'chess.com does not know this player or month.'
            : `chess.com answered with status ${response.status}.`,
          response.status,
        );
        // The pictures that wait would be refused too.
        if (error.refused) for (const job of this.waiting.profiles.splice(0)) job.drop(error);
        throw error;
      }
      await this.sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
    }
  }
}

/**
 * An answer is said to expire 5 seconds after it was made, even when chess.com repeats it for half an
 * hour. That date has no time zone, but it is UTC. Some repeated answers do not have it.
 */
function expiresAt({ headers }: Response): number | null {
  const expires = headers.get('expires');
  return (expires && Date.parse(`${expires.replace(/ GMT$/, '')} GMT`)) || null;
}

/** "Sunday, 27-Dec-2026 19:29:09 GMT+0000", which not every browser can read as it is. */
function modifiedAt({ headers }: Response): number | null {
  const date = /(\d+)-(\w+)-(\d+) ([\d:]+)/.exec(headers.get('last-modified') ?? '');
  return (date && Date.parse(`${date.slice(1).join(' ')} GMT`)) || null;
}

function timedOut(error: unknown): never {
  if (error instanceof DOMException && error.name === 'TimeoutError')
    throw new ChessComError('chess.com did not answer in time.', 0);
  throw error;
}
