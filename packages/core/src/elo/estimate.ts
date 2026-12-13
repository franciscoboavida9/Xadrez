import { CONFIG } from '../config';
import type { ByColor, Color, Confidence, EloEstimate, PlayerStats, TimeClass } from '../types';
import { ratingFromCurve, type MaiaResult } from './maia';
import model from './model.json';

export interface EloInput {
  stats: ByColor<PlayerStats>;
  /** Null when the rating model could not run. */
  maia: MaiaResult | null;
  timeClass: TimeClass;
}

/** Ratings differ per time control, so each has its own starting point. */
export const TIME_CLASSES = ['bullet', 'blitz', 'rapid'] as const;
export interface LinearModel {
  base: Record<(typeof TIME_CLASSES)[number], number>;
  weights: number[];
}

/** What Maia says about one player's moves, as input for the fitted model. */
export function maiaFeatures(maia: MaiaResult, color: Color): number[] | null {
  const curve = maia.curves[color];
  if (!curve) return null;
  const [low = 0, middle = 0, high = 0] = curve;
  return [ratingFromCurve(curve, maia.moves[color]) / 100, middle - low, high - middle, middle];
}

/** What the engine says about one player's moves; used when Maia is not available. */
export function statsFeatures({ accuracy, acpl, counts, moves }: PlayerStats): number[] {
  const rate = (count: number) => count / Math.max(1, moves);
  return [
    accuracy / 10,
    Math.min(acpl, 200) / 10,
    rate(counts.blunder + counts.miss),
    rate(counts.mistake),
  ];
}

export function predict({ base, weights }: LinearModel, features: number[], time: TimeClass) {
  const start = base[time === 'bullet' || time === 'blitz' ? time : 'rapid'];
  return features.reduce((sum, value, i) => sum + value * weights[i]!, start);
}

function confidenceFor(stats: ByColor<PlayerStats>): Confidence {
  const moves = Math.min(stats.white.moves, stats.black.moves);
  return moves < CONFIG.elo.shortGameMoves ? 'low' : moves < 30 ? 'medium' : 'high';
}

/**
 * The chess.com rating at which players typically make moves like these. The coefficients come
 * from scripts/fit.ts, which compares real games with the real ratings of both players.
 */
export function estimateElo({ stats, maia, timeClass }: EloInput): EloEstimate {
  const rating = (color: Color) => {
    const features = maia && maiaFeatures(maia, color);
    const raw = features
      ? predict(model.maia, features, timeClass)
      : predict(model.stats, statsFeatures(stats[color]), timeClass);
    return Math.round(Math.max(CONFIG.elo.min, Math.min(CONFIG.elo.max, raw)));
  };
  return { white: rating('white'), black: rating('black'), confidence: confidenceFor(stats) };
}
