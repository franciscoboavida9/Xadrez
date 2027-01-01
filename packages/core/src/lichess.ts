import { PROFILE_TIMEOUT_MS, SiteClient, SiteError, type ClientOptions } from './requests';

/** The parts of a game from Lichess's API we use. */
export interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  status: string;
  /** Milliseconds since 1970, like `lastMoveAt`. */
  createdAt: number;
  lastMoveAt: number;
  players: { white: LichessPlayer; black: LichessPlayer };
  winner?: 'white' | 'black';
  opening?: { name: string };
  /** In seconds. */
  clock?: { initial: number; increment: number };
  daysPerTurn?: number;
  pgn?: string;
}
export interface LichessPlayer {
  /** Not there for the computer, or somebody without an account. */
  user?: { name: string };
  aiLevel?: number;
  rating?: number;
}

export interface LichessQuery {
  /** When the games began, in milliseconds. */
  since?: number;
  until?: number;
  max: number;
  /** Only games with days for a move. */
  daily?: boolean;
}

const BASE = 'https://lichess.org/api';
const DAILY = 'correspondence';
const SPEEDS = `ultraBullet,bullet,blitz,rapid,classical,${DAILY}`;

interface Waiting {
  id: string;
  resolve: (country: string | null) => void;
  reject: (error: unknown) => void;
}
/** Lichess takes up to 300 names in one request. */
const MAX_NAMES = 300;

/** Client of Lichess's public API, without a login. */
export class LichessClient extends SiteClient {
  private names: Waiting[] = [];

  constructor(options: ClientOptions = {}) {
    super(
      // After a 429 Lichess wants a whole minute of quiet.
      { name: 'Lichess', unknown: 'Lichess does not know this player.', retryBusy: false },
      options,
    );
  }

  /** Finished games, the ones that began last first. Most variants are left out, but not all. */
  async games(username: string, { daily, ...query }: LichessQuery): Promise<LichessGame[]> {
    const params = new URLSearchParams({
      ...Object.fromEntries(Object.entries(query).map(([key, value]) => [key, String(value)])),
      perfType: daily ? DAILY : SPEEDS,
      pgnInJson: 'true',
      clocks: 'true',
      opening: 'true',
    });
    const name = encodeURIComponent(username.trim());
    try {
      const { body } = await this.ask(`${BASE}/games/user/${name}?${params}`, {
        init: { headers: { Accept: 'application/x-ndjson' } },
        read: (answer) => answer.text(),
      });
      return body
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line) as LichessGame);
    } catch (error) {
      if (!(error instanceof SiteError) || error.status !== 404) throw error;
      // Lichess says the same to a browser that it takes for a robot. This throws if it is the name.
      const { body } = await this.ask<{ disabled?: boolean }>(`${BASE}/user/${name}`);
      if (body.disabled) throw error;
      throw new SiteError('Lichess gives no games to this browser.', 403);
    }
  }

  /** The player's flag, or null without one. Everybody who waits is asked for in one request. */
  country(username: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      this.names.push({ id: username.trim().toLowerCase(), resolve, reject });
      if (this.names.length === 1) setTimeout(() => void this.askCountries());
    });
  }

  private async askCountries(): Promise<void> {
    const asked = this.names;
    this.names = [];
    for (let i = 0; i < asked.length; i += MAX_NAMES) {
      const some = asked.slice(i, i + MAX_NAMES);
      try {
        const { body } = await this.ask<{ id: string; profile?: { flag?: string } }[]>(
          `${BASE}/users`,
          {
            kind: 'profiles',
            retries: 0,
            timeoutMs: PROFILE_TIMEOUT_MS,
            init: { method: 'POST', body: some.map(({ id }) => id).join(',') },
          },
        );
        const flags = new Map(body.map(({ id, profile }) => [id, profile?.flag]));
        for (const { id, resolve } of some) resolve(flags.get(id) ?? null);
      } catch (error) {
        for (const { reject } of some) reject(error);
      }
    }
  }
}
