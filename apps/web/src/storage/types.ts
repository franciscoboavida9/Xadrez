import type {
  ByColor,
  GameReview,
  MaiaResult,
  PlayerInfo,
  PositionEval,
  TimeClass,
  GameResult,
} from '@chess-review/core';

export interface GameInfo {
  /** Stable across devices: the chess.com uuid, or a hash of a pasted PGN. */
  id: string;
  source: 'chesscom' | 'pgn';
  url: string | null;
  /** Milliseconds since 1970. */
  playedAt: number;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  /** How the game ended, e.g. "resigned" or "timeout", when known. */
  ending: string | null;
  timeClass: TimeClass;
  timeControl: string | null;
  rated: boolean;
  /** chess.com's own accuracy, on games that were reviewed there. */
  chesscomAccuracy: ByColor<number> | null;
  opening: string | null;
  updatedAt: number;
}

/** The moves are stored apart from the rest, so the list of games loads fast. */
export interface GameRecord extends GameInfo {
  pgn: string;
}

/** A calendar month of one player. Complete months never need to be fetched again. */
export interface MonthRecord {
  /** "username/yyyy/mm" */
  id: string;
  complete: boolean;
}

/** Engine output for one game. Everything else is derived from it, so rules can change freely. */
export interface AnalysisRecord {
  /** `${gameId}|${engine}|${strength}` */
  key: string;
  gameId: string;
  evals: PositionEval[];
  /** Null when the rating model could not run. */
  maia: MaiaResult | null;
  /** Small digest for lists and charts, so they need not load the evaluations. */
  summary: {
    version: number;
    stats: GameReview['stats'];
    opening: GameReview['opening'];
    worst: WorstMove[];
  };
  updatedAt: number;
}

export interface WorstMove {
  ply: number;
  color: 'white' | 'black';
  san: string;
  loss: number;
  classification: 'blunder' | 'miss' | 'mistake';
}

export type AnalysisSummary = Omit<AnalysisRecord, 'evals'>;

export interface ProfileRecord {
  /** Lowercase username. */
  username: string;
  avatar: string | null;
  /** chess.com country code, e.g. "PT". */
  country: string | null;
  updatedAt: number;
}

export interface Backup {
  format: 'chess-review';
  version: 1;
  games: GameRecord[];
  analyses: AnalysisRecord[];
  months: MonthRecord[];
}

/**
 * Everything the app saves goes through this interface. Today it is IndexedDB; a synced
 * implementation can replace it without touching the rest of the app.
 */
export interface GameStore {
  /** Newest first; all of them unless a limit is given. */
  listGames(limit?: number): Promise<GameInfo[]>;
  getGame(id: string): Promise<GameRecord | undefined>;
  /** Adds games that are not stored yet and returns how many were new. */
  addGames(games: GameRecord[]): Promise<number>;

  listSummaries(): Promise<AnalysisSummary[]>;
  getAnalysis(key: string): Promise<AnalysisRecord | undefined>;
  putAnalysis(analysis: AnalysisRecord): Promise<void>;

  /** Every month fetched so far. */
  listMonths(): Promise<MonthRecord[]>;
  putMonth(month: MonthRecord): Promise<void>;

  getProfile(username: string): Promise<ProfileRecord | undefined>;
  putProfile(profile: ProfileRecord): Promise<void>;

  exportAll(): Promise<Backup>;
  importAll(backup: Backup): Promise<void>;
  clear(): Promise<void>;

  /** Called after games or analyses change. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
