import type {
  ByColor,
  GameResult,
  MaiaResult,
  PlayerInfo,
  PositionEval,
  TimeClass,
} from '@chess-review/core';
import type { GameNumbers } from '../library/result';

export interface GameInfo {
  /** The chess.com uuid, "lichess-" and the id there, or a hash of a pasted PGN. */
  id: string;
  source: 'chesscom' | 'lichess' | 'pgn';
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
  /** chess.com's own accuracy, on games that were reviewed there. */
  chesscomAccuracy: ByColor<number> | null;
  opening: string | null;
}

/** The moves are stored apart from the rest, so the list of games loads fast. */
export interface GameRecord extends GameInfo {
  pgn: string;
}

/** A calendar month of one player. */
export interface MonthRecord {
  /** "player/yyyy/mm", see `playerOn` */
  id: string;
  /** Complete months never need to be fetched again. */
  complete: boolean;
  /** How many games it has in the list. For Lichess at least that many. */
  games: number;
  /** When chess.com made the last list, and the last PGN file, we got of it. In milliseconds. */
  listBuilt?: number;
  pgnBuilt?: number;
  /** Lichess: when we last asked for all of it. */
  upTo?: number;
  /** When we last asked for the archive of a time control. */
  archives?: Record<string, number>;
}

/**
 * Engine output for one game. Labels, accuracy and the rest are derived from it, so their rules can
 * change freely.
 */
export interface AnalysisRecord {
  /** `${gameId}|${searchKey}`, see `searchKey` in core. */
  key: string;
  gameId: string;
  evals: PositionEval[];
}

/** Rating-model output for one game. It does not depend on the engine or its budget. */
export interface RatingRecord {
  /** `${gameId}|${MAIA_KEY}`: results of another model or its settings are not found. */
  key: string;
  gameId: string;
  maia: MaiaResult;
}

/** The numbers of a reviewed game, worked out from its analysis, which takes long for many games. */
export interface ResultRecord {
  /** The analysis key, see `AnalysisRecord`. */
  key: string;
  /** What they were worked out with. */
  rules: string;
  result: GameNumbers;
}

export interface ProfileRecord {
  /** The player in lowercase, see `playerOn`. */
  username: string;
  avatar: string | null;
  /** Country code of chess.com or Lichess, e.g. "PT". */
  country: string | null;
  updatedAt: number;
}
