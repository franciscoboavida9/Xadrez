import { CONFIG } from './config';
import type { ByColor, Color, Confidence, EloEstimate, PlayerStats, TimeClass } from './types';

export interface EloInput {
  stats: ByColor<PlayerStats>;
  /** The players' real ratings; null when the PGN has none. */
  ratings: ByColor<number | null>;
  timeClass: TimeClass;
}

const { typicalError, errorFloor, pointsPerStep, min, max, shortGameMoves } = CONFIG.elo;

/** Below 100% accuracy by this much. Compared as a ratio: 90% to 95% is half the errors. */
const logError = (accuracy: number) => Math.log(Math.max(errorFloor, 100 - accuracy));

function confidenceFor(stats: ByColor<PlayerStats>): Confidence {
  const moves = Math.min(stats.white.moves, stats.black.moves);
  return moves < shortGameMoves ? 'low' : moves < 30 ? 'medium' : 'high';
}

/**
 * How strongly each player played in this one game: their real rating, moved up or down by how
 * their accuracy compares with what is typical at that rating. Null without a real rating.
 */
export function estimateElo({ stats, ratings, timeClass }: EloInput): EloEstimate {
  const { start, perPoint } =
    typicalError[timeClass === 'bullet' || timeClass === 'blitz' ? timeClass : 'rapid'];
  const estimate = (color: Color) => {
    const rating = ratings[color];
    if (rating === null || stats[color].moves === 0) return null;
    const better = start + perPoint * rating - logError(stats[color].accuracy);
    const raw = rating + pointsPerStep * better;
    return Math.round(Math.max(min, Math.min(max, raw)) / 10) * 10;
  };
  return { white: estimate('white'), black: estimate('black'), confidence: confidenceFor(stats) };
}
