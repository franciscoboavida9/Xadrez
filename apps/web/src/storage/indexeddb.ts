import Dexie, { type EntityTable } from 'dexie';
import type {
  AnalysisRecord,
  AnalysisSummary,
  Backup,
  GameInfo,
  GameRecord,
  GameStore,
  MonthRecord,
  ProfileRecord,
} from './types';

class Database extends Dexie {
  games!: EntityTable<GameInfo, 'id'>;
  pgns!: EntityTable<{ id: string; pgn: string }, 'id'>;
  analyses!: EntityTable<AnalysisRecord, 'key'>;
  /** Copies of the analyses without the bulky evaluations. */
  summaries!: EntityTable<AnalysisSummary, 'key'>;
  months!: EntityTable<MonthRecord, 'id'>;
  profiles!: EntityTable<ProfileRecord, 'username'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      games: 'id, playedAt',
      pgns: 'id',
      analyses: 'key, gameId',
      summaries: 'key, gameId',
      months: 'id',
      profiles: 'username',
    });
  }
}

const withoutEvals = ({ evals: _evals, ...summary }: AnalysisRecord): AnalysisSummary => summary;
const withoutPgn = ({ pgn: _pgn, ...info }: GameRecord): GameInfo => info;
const onlyPgn = ({ id, pgn }: GameRecord) => ({ id, pgn });

export class IndexedDbStore implements GameStore {
  private readonly db: Database;
  private readonly listeners = new Set<() => void>();

  constructor(name = 'chess-review') {
    this.db = new Database(name);
  }

  listGames = (limit = Infinity) =>
    this.db.games.orderBy('playedAt').reverse().limit(limit).toArray();

  async getGame(id: string): Promise<GameRecord | undefined> {
    const [info, moves] = await Promise.all([this.db.games.get(id), this.db.pgns.get(id)]);
    return info && moves && { ...info, pgn: moves.pgn };
  }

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

  listSummaries = () => this.db.summaries.toArray();
  getAnalysis = (key: string) => this.db.analyses.get(key);

  async putAnalysis(analysis: AnalysisRecord): Promise<void> {
    await this.db.transaction('rw', this.db.analyses, this.db.summaries, async () => {
      await this.db.analyses.put(analysis);
      await this.db.summaries.put(withoutEvals(analysis));
    });
    this.changed();
  }

  listMonths = () => this.db.months.toArray();
  putMonth = async (month: MonthRecord) => void (await this.db.months.put(month));

  getProfile = (username: string) => this.db.profiles.get(username.toLowerCase());
  putProfile = async (profile: ProfileRecord) => void (await this.db.profiles.put(profile));

  async exportAll(): Promise<Backup> {
    const moves = new Map((await this.db.pgns.toArray()).map(({ id, pgn }) => [id, pgn]));
    return {
      format: 'chess-review',
      version: 1,
      games: (await this.db.games.toArray()).map((g) => ({ ...g, pgn: moves.get(g.id)! })),
      analyses: await this.db.analyses.toArray(),
      months: await this.listMonths(),
    };
  }

  /** Merges a backup: for records on both sides the newer one wins. */
  async importAll(backup: Backup): Promise<void> {
    if (backup?.format !== 'chess-review' || backup.version !== 1 || !Array.isArray(backup.games))
      throw new Error('This file is not a chess-review backup.');
    const { db } = this;
    await db.transaction(
      'rw',
      [db.games, db.pgns, db.analyses, db.summaries, db.months],
      async () => {
        const games = await db.games.bulkGet(backup.games.map((g) => g.id));
        const newGames = backup.games.filter((g, i) => (games[i]?.updatedAt ?? -1) < g.updatedAt);
        await db.games.bulkPut(newGames.map(withoutPgn));
        await db.pgns.bulkPut(newGames.map(onlyPgn));
        const analyses = await db.summaries.bulkGet(backup.analyses.map((a) => a.key));
        const newer = backup.analyses.filter(
          (a, i) => (analyses[i]?.updatedAt ?? -1) < a.updatedAt,
        );
        await db.analyses.bulkPut(newer);
        await db.summaries.bulkPut(newer.map(withoutEvals));
        const months = new Set(
          (await db.months.toArray()).filter((m) => m.complete).map((m) => m.id),
        );
        await db.months.bulkPut(backup.months.filter((m) => !months.has(m.id)));
      },
    );
    this.changed();
  }

  async clear(): Promise<void> {
    await Promise.all(this.db.tables.map((table) => table.clear()));
    this.changed();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
