import { parseTimeControl } from '../pgn';
import { otherColor, type Color, type ParsedGame } from '../types';
import { MAIA_GRID, type MaiaResult } from './maia';

/**
 * What the Elo formula is given about one player, all derived from the game itself: how likely
 * Maia-3 finds their moves at each rating, the same for the opponent, how they used the clock, and
 * the time control. See CALIBRATION.md for how the recipe was chosen.
 */
export const ELO_FEATURES = {
  /** Moves of one game depend on each other, so each counts for less than a whole one. */
  evidence: 0.7,
  /** Spread of the rating gap between paired players. */
  gap: 100,
  /** Ratings considered, every `step`, between the ends of MAIA_GRID. */
  step: 25,
  /** Where the formula may bend, in hundreds. */
  knots: [6, 8, 10, 12, 14, 16, 18, 20, 22],
  /**
   * The clock features of a typical player of the calibration games (medians), for a player whose
   * clock is not known, such as in a pasted PGN without clock times.
   */
  typicalClock: [0.715, -0.716, 0.071, 0],
} as const;

const RATINGS = Array.from(
  { length: (MAIA_GRID.at(-1)! - MAIA_GRID[0]!) / ELO_FEATURES.step + 1 },
  (_, i) => MAIA_GRID[0]! + i * ELO_FEATURES.step,
);

/** A curve at MAIA_GRID, filled in between its points, times the evidence of `moves` moves. */
function logLikelihood(curve: readonly number[], moves: number): number[] {
  return RATINGS.map((rating) => {
    let i = 0;
    while (i < MAIA_GRID.length - 2 && MAIA_GRID[i + 1]! < rating) i++;
    const share = (rating - MAIA_GRID[i]!) / (MAIA_GRID[i + 1]! - MAIA_GRID[i]!);
    const value = curve[i]! + share * (curve[i + 1]! - curve[i]!);
    return value * moves * ELO_FEATURES.evidence;
  });
}

/** Mean and spread of the ratings, weighted by exp(log-likelihood). */
function spread(log: number[]): { mean: number; sd: number } {
  const top = Math.max(...log);
  const weights = log.map((value) => Math.exp(value - top));
  const total = weights.reduce((a, b) => a + b, 0);
  const mean = weights.reduce((sum, w, i) => sum + w * RATINGS[i]!, 0) / total;
  const variance = weights.reduce((sum, w, i) => sum + w * (RATINGS[i]! - mean) ** 2, 0) / total;
  return { mean, sd: Math.sqrt(variance) };
}

/**
 * The player's rating given both players' moves, when players are paired by rating: the
 * opponent's evidence, spread by the usual gap between them, adds to the player's own.
 */
function joint(own: number[], opponent: number[]): { mean: number; sd: number } {
  const { step, gap } = ELO_FEATURES;
  const top = Math.max(...opponent);
  const theirs = opponent.map((value) => Math.exp(value - top));
  const reach = Math.ceil((3 * gap) / step);
  return spread(
    own.map((value, i) => {
      let sum = 0;
      for (let d = -reach; d <= reach; d++) {
        const j = i + d;
        if (j >= 0 && j < theirs.length)
          sum += theirs[j]! * Math.exp(-0.5 * ((d * step) / gap) ** 2);
      }
      return value + Math.log(sum + 1e-300);
    }),
  );
}

/**
 * How a player used the clock: time per move against what the time control allows on average,
 * the typical move's time, the share of instant moves, and the share played in time trouble.
 * Null with fewer than ten clock readings or no time control.
 */
function clockUse(game: ParsedGame, color: Color): number[] | null {
  const parsed = parseTimeControl(game.timeControl);
  if (!parsed) return null;
  const { base, increment } = parsed;
  const own = game.moves.filter((m) => m.color === color);
  const times = own.flatMap((m) => (m.timeSpent === null ? [] : [m.timeSpent]));
  const clocks = own.flatMap((m) => (m.clock === null ? [] : [m.clock]));
  if (times.length < 10) return null;
  const nominal = base / 40 + increment;
  const median = [...times].sort((a, b) => a - b)[times.length >> 1]!;
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const instant = times.filter((t) => t <= Math.max(0.5, nominal * 0.05)).length / times.length;
  const trouble = clocks.filter((c) => c < base * 0.1).length / clocks.length;
  return [mean / nominal, Math.log((median + 0.1) / nominal), instant, trouble];
}

/** What the clock and the time control say, for the player and, if `opponent`, the other one. */
function clockFeatures(game: ParsedGame, color: Color, opponent: boolean): number[] {
  const parsed = parseTimeControl(game.timeControl);
  const typical = ELO_FEATURES.typicalClock;
  const mine = clockUse(game, color) ?? typical;
  const theirs = clockUse(game, otherColor(color)) ?? mine;
  return [
    ...mine,
    ...(opponent ? theirs : []),
    // Daily games and games without a time control count as ten minutes.
    Math.log(parsed?.base ?? 600),
    (parsed?.increment ?? 0) > 0 ? 1 : 0,
  ];
}

const hinges = (mean: number) => ELO_FEATURES.knots.map((knot) => Math.max(0, mean / 100 - knot));

/** The inputs of the Elo formula for one player, and which formula they are for. */
export interface EloFeatures {
  /** `paired` when the opponent's moves count too, `alone` when only the player's own do. */
  kind: 'paired' | 'alone';
  values: number[];
}

/**
 * The inputs of the Elo formula for one player, or null if Maia says nothing about them.
 * `paired`: a rated game from a pool that pairs players of about the same rating, so the
 * opponent's moves count too, when Maia has an answer for the opponent.
 */
export function eloFeatures(
  maia: MaiaResult,
  game: ParsedGame,
  color: Color,
  paired: boolean,
): EloFeatures | null {
  const curve = maia.curves[color];
  if (!curve) return null;
  const own = logLikelihood(curve, maia.moves[color]);
  const alone = spread(own);
  const opponentCurve = paired ? maia.curves[otherColor(color)] : null;
  const moves = maia.moves[color] / 10;
  if (!opponentCurve) {
    const values = [
      alone.mean / 100,
      alone.sd / 100,
      ...hinges(alone.mean),
      Math.max(...curve),
      moves,
      ...clockFeatures(game, color, false),
    ];
    return { kind: 'alone', values };
  }
  const opponent = logLikelihood(opponentCurve, maia.moves[otherColor(color)]);
  const both = joint(own, opponent);
  const values = [
    both.mean / 100,
    both.sd / 100,
    ...hinges(both.mean),
    (alone.mean - spread(opponent).mean) / 100,
    Math.max(...curve),
    Math.max(...opponentCurve),
    moves,
    ...clockFeatures(game, color, true),
  ];
  return { kind: 'paired', values };
}
