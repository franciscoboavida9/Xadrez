export type Color = 'white' | 'black';
export const otherColor = (color: Color): Color => (color === 'white' ? 'black' : 'white');
export type ByColor<T> = Record<Color, T>;
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'unknown';
export type PieceLetter = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

/** Engine score. `cp` is always from White's point of view; mates name the side that wins. */
export type Score =
  | { kind: 'cp'; cp: number }
  /** `moves` is the distance to mate; 0 means the mate is on the board. */
  | { kind: 'mate'; moves: number; winner: Color };

export interface EngineLine {
  score: Score;
  /** Principal variation in UCI notation. Empty when the game is over. */
  pv: string[];
  depth: number;
}

export interface PositionEval {
  fen: string;
  /** Best line first. Never empty. */
  lines: [EngineLine, ...EngineLine[]];
}

export interface PlayerInfo {
  name: string;
  rating: number | null;
}

export interface ParsedMove {
  /** 1-based half-move number within the game. */
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: PieceLetter;
  captured: PieceLetter | null;
  promotion: PieceLetter | null;
  fenBefore: string;
  fenAfter: string;
  /** Seconds left on the mover's clock after the move. */
  clock: number | null;
  /** Seconds spent on the move. */
  timeSpent: number | null;
}

export interface ParsedGame {
  headers: Record<string, string>;
  white: PlayerInfo;
  black: PlayerInfo;
  result: GameResult;
  timeControl: string | null;
  timeClass: TimeClass;
  /** ISO date (yyyy-mm-dd) or null. */
  date: string | null;
  initialFen: string;
  moves: ParsedMove[];
}

export const CLASSIFICATIONS = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export interface MoveReview {
  ply: number;
  classification: Classification;
  /** Win chance (0-100) for the mover, before and after the move. */
  winBefore: number;
  winAfter: number;
  /** Expected points lost, 0-1. */
  loss: number;
}

/** A few moves that show why a move got its label. */
export interface Line {
  /**
   * What follows the move played, what should have been played instead, or, for a Great move, how
   * the second-best move fails.
   */
  kind: 'played' | 'best' | 'other';
  /** Never empty. */
  moves: ParsedMove[];
}

/** What the feedback card says about a move. Slow to work out, so only done for the one shown. */
export interface MoveDetails {
  /** The engine's choice. */
  best: ParsedMove | null;
  /** The one that explains the move best comes first. */
  lines: Line[];
  explanation: string;
  /** The explanation for whoever does not want to know the better move yet. */
  unnamed: string;
}

export interface Opening {
  eco: string;
  name: string;
}

export interface PlayerStats {
  moves: number;
  /** Average centipawn loss, evals capped at +-1000. */
  acpl: number;
  accuracy: number;
  /** Average win chance (0-100) after the player's own moves: how good their positions were. */
  winChance: number;
  counts: Record<Classification, number>;
}

export interface GameReview {
  moves: MoveReview[];
  evals: PositionEval[];
  stats: ByColor<PlayerStats>;
  opening: Opening | null;
}

export interface EloEstimate extends ByColor<number | null> {
  /** One side has too few moves for a reliable estimate. */
  tooShort: boolean;
}
