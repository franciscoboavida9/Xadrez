import { CONFIG } from '../config';
import {
  type ByColor,
  type Color,
  type Confidence,
  type EloEstimate,
  type ParsedGame,
  type PlayerStats,
  type TimeClass,
} from '../types';
import { eloFeatures } from './features';
import type { MaiaResult } from './maia';
import model from './model.json';

export interface EloInput {
  stats: ByColor<PlayerStats>;
  /** Null when the rating model could not run. */
  maia: MaiaResult | null;
  timeClass: TimeClass;
  /** The game, for its time control and clock readings. */
  game: ParsedGame;
  /**
   * A rated game from chess.com's pool, where players meet others of about their own rating. Each
   * player's moves then also say something about the other's rating.
   */
  paired: boolean;
}

/** Ratings differ per time control, so each has its own starting point. */
export const TIME_CLASSES = ['bullet', 'blitz', 'rapid'] as const;
export interface LinearModel {
  base: Record<(typeof TIME_CLASSES)[number], number>;
  weights: number[];
}

/**
 * What the engine says about one player's moves; used when Maia is not available. Only the average
 * loss in pawns: accuracy and the counts of mistakes say the same and made the estimate no better.
 */
export const statsFeatures = ({ acpl }: PlayerStats): number[] => [acpl / 100];

export function predict({ base, weights }: LinearModel, features: number[], time: TimeClass) {
  const start = base[time === 'bullet' || time === 'blitz' ? time : 'rapid'];
  return features.reduce((sum, value, i) => sum + value * weights[i]!, start);
}

/** To the nearest multiple of 50: 1124 becomes 1100, 1125 becomes 1150. */
export function roundElo(rating: number): number {
  const { min, max, step } = CONFIG.elo;
  return Math.max(min, Math.min(max, Math.round(rating / step) * step));
}

function confidenceFor(stats: ByColor<PlayerStats>): Confidence {
  const moves = Math.min(stats.white.moves, stats.black.moves);
  return moves < CONFIG.elo.shortGameMoves ? 'low' : moves < 30 ? 'medium' : 'high';
}

/**
 * The chess.com rating at which players typically make moves like these. The players' real ratings
 * are not used. In a paired game the opponent's moves count too. The coefficients come from
 * scripts/fit-elo.ts, see CALIBRATION.md.
 */
export function estimateElo({ stats, maia, timeClass, game, paired }: EloInput): EloEstimate {
  const rating = (color: Color) => {
    if (stats[color].moves === 0) return null;
    const features = maia && eloFeatures(maia, game, color, paired);
    if (!features) return roundElo(predict(model.stats, statsFeatures(stats[color]), timeClass));
    return roundElo(predict(model[features.kind], features.values, timeClass));
  };
  return { white: rating('white'), black: rating('black'), confidence: confidenceFor(stats) };
}
