import { PROFILE_TIMEOUT_MS, SiteClient, SiteError, type ClientOptions } from './requests';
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

const BASE = 'https://api.chess.com/pub/player';
/** The archive of a time control can be several MB, and is only a third place to look. */
const ARCHIVE_TIMEOUT_MS = 30_000;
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
export class ChessComClient extends SiteClient {
  constructor(options: ClientOptions = {}) {
    super(
      {
        name: 'chess.com',
        unknown: 'chess.com does not know this player or month.',
        retryBusy: true,
      },
      options,
    );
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
      if (error instanceof SiteError && error.status === 404)
        return { avatar: null, country: null };
      throw error;
    }
  }

  private async get<T>(
    url: string,
    options?: Parameters<typeof this.ask<T>>[1],
  ): Promise<Answer<T>> {
    const { body, response } = await this.ask<T>(url, options);
    const modified = modifiedAt(response);
    return { body, built: expiresAt(response) ?? modified, modified };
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
