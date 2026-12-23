import { CONFIG } from '../config';
import {
  otherColor,
  type ByColor,
  type Color,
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
  /** Only used when `needsMaia`. Null when it did not run or failed. */
  maia: MaiaResult | null;
  game: ParsedGame;
}

/** Ratings differ per time control, so each has its own starting point. */
interface LinearModel {
  base: Record<'bullet' | 'blitz' | 'rapid', number>;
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

/** Neither player has a rating, so Maia has to estimate where to start from. */
export const needsMaia = ({ white, black }: ParsedGame): boolean => !white.rating && !black.rating;

/** The rating a player of this strength usually has, from the moves alone. */
function usualRating({ stats, maia, game }: EloInput, color: Color): number {
  const features = maia && eloFeatures(maia, game, color);
  return features
    ? predict(model.maia, features, game.timeClass)
    : predict(model.stats, statsFeatures(stats[color]), game.timeClass);
}

/** What CONFIG.elo.game explains; scripts/fit-elo.ts tries others. */
export interface EloConstants {
  reach: readonly [number, number];
  middle: readonly [number, number];
  width: number;
  losing: number;
}

/**
 * How well someone with this rating played: their rating, plus or minus what the accuracy says. A
 * lost position is easy to play accurately, so there the accuracy counts for less.
 */
export function gameElo(
  rating: number,
  { accuracy, winChance }: PlayerStats,
  { reach, middle, width, losing }: EloConstants = CONFIG.elo.game,
): number {
  const at = ([start, perPoint]: readonly [number, number]) => start + perPoint * rating;
  const corrected = accuracy + losing * Math.min(0, winChance - 50);
  return rating + at(reach) * Math.tanh((corrected - at(middle)) / width);
}

/**
 * How well each player played in this game, as a rating. It resembles chess.com's Game Rating,
 * whose formula is secret: see CALIBRATION.md. A player without a rating counts as their opponent,
 * whom they were probably paired with.
 */
export function estimateElo(input: EloInput): EloEstimate {
  const { stats, game } = input;
  const elo = (color: Color) => {
    if (stats[color].moves === 0) return null;
    const known = game[color].rating || game[otherColor(color)].rating;
    return roundElo(gameElo(known || usualRating(input, color), stats[color]));
  };
  const tooShort = Math.min(stats.white.moves, stats.black.moves) < CONFIG.elo.shortGameMoves;
  return { white: elo('white'), black: elo('black'), tooShort };
}
