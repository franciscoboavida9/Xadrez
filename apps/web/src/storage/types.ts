import type {
  ByColor,
  GameResult,
  MaiaResult,
  PlayerInfo,
  PositionEval,
  TimeClass,
} from '@chess-review/core';

export interface GameInfo {
  /** The chess.com uuid, or a hash of a pasted PGN. */
  id: string;
  source: 'chesscom' | 'pgn';
  url: string | null;
  /** Milliseconds since 1970. */
  playedAt: number;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  /** How the game ended, e.g. "checkmate" or "timeout", when known. */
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

/** A calendar month of one player. */
export interface MonthRecord {
  /** "username/yyyy/mm" */
  id: string;
  /** Complete months never need to be fetched again. */
  complete: boolean;
  /** How many games it has in the list. */
  games: number;
}

/** Engine and rating-model output for one game. Everything else is derived from it, so rules can change freely. */
export interface AnalysisRecord {
  /** `${gameId}|${engine}|${strength}` */
  key: string;
  gameId: string;
  evals: PositionEval[];
  /** Null when the rating model could not run. */
  maia: MaiaResult | null;
  updatedAt: number;
}

export interface ProfileRecord {
  /** Lowercase username. */
  username: string;
  avatar: string | null;
  /** chess.com country code, e.g. "PT". */
  country: string | null;
  updatedAt: number;
}
