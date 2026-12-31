import Dexie, { type EntityTable } from 'dexie';
import { MAIA_KEY, type MaiaResult, type PositionEval } from '@chess-review/core';
import type {
  AnalysisRecord,
  GameInfo,
  GameRecord,
  MonthRecord,
  ProfileRecord,
  RatingRecord,
  ResultRecord,
} from './types';

class Database extends Dexie {
  games!: EntityTable<GameInfo, 'id'>;
  pgns!: EntityTable<{ id: string; pgn: string }, 'id'>;
  analyses!: EntityTable<AnalysisRecord, 'key'>;
  ratings!: EntityTable<RatingRecord, 'key'>;
  /** Positions of analyses that are not finished yet, one row each. The key is [key, index]. */
  partials!: Dexie.Table<PartialRecord, [string, number]>;
  months!: EntityTable<MonthRecord, 'id'>;
  profiles!: EntityTable<ProfileRecord, 'username'>;
  results!: EntityTable<ResultRecord, 'key'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      games: 'id, playedAt',
      pgns: 'id',
      analyses: 'key',
      months: 'id',
      profiles: 'username',
    });
    // Rating-model results moved to a table of their own, and keys now name the whole search. The
    // old analyses can never be found again, and their ratings come from another model: both go.
    this.version(2)
      .stores({ ratings: 'key' })
      .upgrade((tx) => tx.table('analyses').clear());
    // Engine results are also saved one position at a time, so a game that was left carries on.
    this.version(3).stores({ partials: '[key+index]' });
    this.version(4).stores({ results: 'key' });
  }
}

/** One position of an analysis that is still going on. */
interface PartialRecord {
  /** The analysis key, see `AnalysisRecord`. */
  key: string;
  index: number;
  evaluation: PositionEval;
}

/** Rating-model results depend on the model and its settings, not on the engine. */
const ratingKey = (gameId: string) => `${gameId}|${MAIA_KEY}`;

const withoutPgn = ({ pgn: _pgn, ...info }: GameRecord): GameInfo => info;
const onlyPgn = ({ id, pgn }: GameRecord) => ({ id, pgn });

/** Everything the app saves. The rest of the app does not know that it is IndexedDB. */
export class GameStore {
  private readonly db: Database;
  /** The other tabs, which show the same data. */
  private readonly tabs: BroadcastChannel;
  private readonly listeners = new Set<(gameId?: string) => void>();

  // The parked full version uses the name "chess-review"; its data stays untouched.
  constructor(name = 'chess-review-mvp') {
    this.db = new Database(name);
    this.tabs = new BroadcastChannel(name);
    this.tabs.onmessage = ({ data }: MessageEvent<string | undefined>) => this.tell(data);
  }

  /** Games played at or after `from`, newest first. */
  listGames = (from: number): Promise<GameInfo[]> =>
    this.db.games.where('playedAt').aboveOrEqual(from).reverse().toArray();

  async getGame(id: string): Promise<GameRecord | undefined> {
    const [info, moves] = await Promise.all([this.db.games.get(id), this.db.pgns.get(id)]);
    return info && moves && { ...info, pgn: moves.pgn };
  }

  /** Adds games that are not stored yet and returns how many were new. */
  async addGames(games: GameRecord[]): Promise<number> {
    const added = await this.db.transaction('rw', this.db.games, this.db.pgns, async () => {
      const known = await this.db.games.bulkGet(games.map((g) => g.id));
      const fresh = games.filter((_, i) => !known[i]);
      await this.db.games.bulkPut(fresh.map(withoutPgn));
      await this.db.pgns.bulkPut(fresh.map(onlyPgn));
      return fresh.length;
    });
    if (added) this.changed();
    return added;
  }

  getAnalysis = (key: string) => this.db.analyses.get(key);
  /** Of every finished analysis. */
  listAnalysisKeys = (): Promise<string[]> => this.db.analyses.toCollection().primaryKeys();
  /** Saves a finished analysis, and forgets the positions that were saved on the way. */
  async putAnalysis(analysis: AnalysisRecord): Promise<void> {
    await this.db.transaction('rw', this.db.analyses, this.db.partials, async () => {
      await this.db.analyses.put(analysis);
      await this.partialsOf(analysis.key).delete();
    });
    this.changed(analysis.gameId);
  }

  /** Positions saved so far of an analysis that was not finished, by index. */
  async getPartial(key: string): Promise<(PositionEval | undefined)[]> {
    const known: (PositionEval | undefined)[] = [];
    for (const { index, evaluation } of await this.partialsOf(key).toArray())
      known[index] = evaluation;
    return known;
  }
  /** Saves one position as soon as it is known. Nothing is shown from it, so nobody is told. */
  putPartial = async (key: string, index: number, evaluation: PositionEval) =>
    void (await this.db.partials.put({ key, index, evaluation }));

  /** Forgets analyses made with other settings than `searches` (see `searchKey`): nothing finds them. */
  async dropSearchesExcept(searches: string[]): Promise<void> {
    const old = (key: string) => !searches.includes(key.slice(key.indexOf('|') + 1));
    const { partials, analyses, results } = this.db;
    // Only the keys are read, because the analyses are large.
    for (const table of [analyses, results])
      await table.bulkDelete((await table.toCollection().primaryKeys()).filter(old));
    await partials.bulkDelete(
      (await partials.toCollection().primaryKeys()).filter(([key]) => old(key)),
    );
  }

  private partialsOf = (key: string) =>
    this.db.partials.where('[key+index]').between([key, Dexie.minKey], [key, Dexie.maxKey]);

  /** The rating model's result for a game, if it ran with the current model. */
  getRating = (gameId: string) => this.db.ratings.get(ratingKey(gameId));
  async putRating(gameId: string, maia: MaiaResult): Promise<void> {
    await this.db.ratings.put({ key: ratingKey(gameId), gameId, maia });
    this.changed(gameId);
  }

  /** The ones that exist, in no fixed relation to `keys`. */
  getResults = async (keys: string[]): Promise<ResultRecord[]> =>
    (await this.db.results.bulkGet(keys)).filter((result) => result !== undefined);
  putResult = async (result: ResultRecord) => void (await this.db.results.put(result));

  /** Every month fetched so far. */
  listMonths = () => this.db.months.toArray();
  putMonth = async (month: MonthRecord) => void (await this.db.months.put(month));

  getProfile = (username: string) => this.db.profiles.get(username.toLowerCase());
  putProfile = async (profile: ProfileRecord) => void (await this.db.profiles.put(profile));

  /**
   * Calls back after games or analyses change; with a `gameId` not for the results of other games.
   * Returns an unsubscribe function.
   */
  subscribe(listener: () => void, gameId?: string): () => void {
    const heard = (changed?: string) => {
      if (!changed || !gameId || changed === gameId) listener();
    };
    this.listeners.add(heard);
    return () => this.listeners.delete(heard);
  }

  /** Without a `gameId`: the list of games. */
  private changed(gameId?: string): void {
    this.tabs.postMessage(gameId);
    this.tell(gameId);
  }
  private tell(gameId?: string): void {
    for (const listener of this.listeners) listener(gameId);
  }
}
