import { Chess } from 'chess.js';
import { gameAccuracy, moveAccuracy } from './accuracy';
import { boardFromFen, squareIndex, staticExchange } from './board';
import { CONFIG } from './config';
import { findOpening, type OpeningBook } from './openings';
import { sacrificeOf } from './tactics';
import {
  CLASSIFICATIONS,
  otherColor,
  type ByColor,
  type Classification,
  type Color,
  type GameReview,
  type MoveReview,
  type ParsedGame,
  type ParsedMove,
  type PlayerStats,
  type PositionEval,
  type Score,
} from './types';
import { toCappedCp, winPercent } from './winprob';

export interface ClassifyInput {
  move: ParsedMove;
  /** The opponent's move just before, if any. */
  previous: ParsedMove | null;
  /** Expected points the opponent lost with that move. */
  previousLoss: number;
  before: PositionEval;
  after: PositionEval;
  isBook: boolean;
  /** Only scripts/labels.ts changes this. */
  bestMargin?: number;
}

const zone = (win: number): number =>
  win < CONFIG.great.losingBelow ? 0 : win > CONFIG.great.winningAbove ? 2 : 1;

const isRecapture = (move: ParsedMove, previous: ParsedMove | null): boolean =>
  Boolean(previous?.captured && move.captured && previous.to === move.to);

/**
 * Moves that anyone would find, so they are not Great even when everything else loses: taking
 * material that was left to be won, and answering a check.
 */
export function isObvious(move: ParsedMove): boolean {
  if (move.captured) {
    const board = boardFromFen(move.fenBefore);
    if (staticExchange(board, squareIndex(move.from), squareIndex(move.to)) >= 1) return true;
  }
  return inCheck(move);
}

const inCheck = (move: ParsedMove): boolean => new Chess(move.fenBefore).inCheck();

const isMate = (score: Score, winner: Color): boolean =>
  score.kind === 'mate' && score.winner === winner;
/** A forced mate for `winner` in 1 to `within` moves. */
const shortMate = (score: Score, winner: Color, within: number): boolean =>
  score.kind === 'mate' && score.winner === winner && score.moves > 0 && score.moves <= within;

/** The mover had a short forced mate, and the move played gives it up. */
function missesMate(move: ParsedMove, before: PositionEval, after: PositionEval) {
  const [best] = before.lines;
  return (
    best.pv[0] !== move.uci &&
    shortMate(best.score, move.color, CONFIG.miss.mateWithin) &&
    !isMate(after.lines[0].score, move.color)
  );
}

/**
 * The move lets the opponent force a short mate, and the mover's best moves would not have been
 * mated too. The second line guards against a search that missed a mate coming anyway.
 */
function allowsMate(move: ParsedMove, before: PositionEval, after: PositionEval) {
  const [best, second] = before.lines;
  const opponent = otherColor(move.color);
  return (
    best.pv[0] !== move.uci &&
    shortMate(after.lines[0].score, opponent, CONFIG.allowsMate.within) &&
    !isMate(best.score, opponent) &&
    !(second && isMate(second.score, opponent))
  );
}

/**
 * Whether a move can only be judged by knowing the second-best one: it was the engine's choice,
 * and the position was good enough for it to be Great or Brilliant.
 */
export const needsSecondLine = (
  move: ParsedMove,
  previous: ParsedMove | null,
  { lines: [best] }: PositionEval,
): boolean =>
  best.pv[0] === move.uci &&
  !isRecapture(move, previous) &&
  winPercent(best.score, move.color) >= CONFIG.great.losingBelow;

export function classifyMove(input: ClassifyInput): {
  classification: Classification;
  loss: number;
  winBefore: number;
  winAfter: number;
} {
  const { move, previous, previousLoss, before, after, isBook } = input;
  const { bestMargin = CONFIG.best.margin } = input;
  const pov = move.color;
  const [best, second] = before.lines;
  /** The engine's own choice, as opposed to a move that is just as good. */
  const isBest = best.pv[0] === move.uci;
  const winBefore = winPercent(best.score, pov);
  // The best move loses nothing by definition; the difference is only search noise.
  const winAfter = isBest ? winBefore : Math.min(winBefore, winPercent(after.lines[0].score, pov));
  const limits = CONFIG.loss;
  const intoMate = !isBook && allowsMate(move, before, after);
  // Walking into mate costs at least the most a Mistake can, so the accuracy agrees with the label.
  const loss = Math.max((winBefore - winAfter) / 100, intoMate ? limits.mistake : 0);
  const result = (classification: Classification) => ({
    classification,
    loss,
    winBefore,
    winAfter,
  });

  if (isBook) return result('book');
  if (intoMate) return result('blunder');
  // Win chances treat a mate like +10, so a move that keeps +12 would lose nothing. A short mate
  // given up is a missed chance, unless the move is bad enough for a worse label of its own.
  if (missesMate(move, before, after) && loss <= limits.inaccuracy) return result('miss');

  const recapture = isRecapture(move, previous);
  if ((second || !isBest) && !recapture && loss <= CONFIG.brilliant.maxLoss && !move.promotion) {
    const alternative = second && isBest ? winPercent(second.score, pov) : winBefore;
    if (
      winAfter >= CONFIG.brilliant.minWinAfter &&
      alternative <= CONFIG.brilliant.maxAlternativeWin &&
      (sacrificeOf(move)?.net ?? 0) >= CONFIG.brilliant.minSacrifice &&
      // A king that has to step out of check offers nothing of its own free will.
      !(move.piece === 'k' && inCheck(move))
    )
      return result('brilliant');
  }
  if (second && !recapture && isBest && !isObvious(move)) {
    const secondWin = winPercent(second.score, pov);
    if (
      (winBefore - secondWin) / 100 >= CONFIG.great.minGapToSecond &&
      zone(winBefore) !== zone(secondWin)
    )
      return result('great');
  }
  if (isBest || loss <= bestMargin) return result('best');

  const { miss } = CONFIG;
  if (
    previousLoss >= miss.minOpponentLoss &&
    loss >= miss.minLoss &&
    loss >= previousLoss * miss.minGiveBack &&
    winBefore >= miss.minWinBefore &&
    winAfter >= miss.minWinAfter
  )
    return result('miss');

  if (loss <= limits.excellent) return result('excellent');
  if (loss <= limits.good) return result('good');
  if (loss <= limits.inaccuracy) return result('inaccuracy');
  if (loss <= limits.mistake) return result('mistake');
  return result('blunder');
}

const emptyCounts = () =>
  Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as Record<Classification, number>;

/** Review of the part of a game that is evaluated so far (`evals` for the first positions). */
export const reviewStart = (
  game: ParsedGame,
  evals: PositionEval[],
  book: OpeningBook,
): GameReview => {
  const moves = game.moves.slice(0, Math.max(0, evals.length - 1));
  if (evals.length > 0) return reviewGame({ ...game, moves }, evals, book);
  const none = (): PlayerStats => ({ moves: 0, acpl: 0, accuracy: 100, counts: emptyCounts() });
  return { moves: [], evals: [], stats: { white: none(), black: none() }, opening: null };
};

/** Opening theory is perfect play. Its positions only get a glance, so their loss is mostly noise. */
const lossForAccuracy = ({ classification, loss }: Pick<MoveReview, 'classification' | 'loss'>) =>
  classification === 'book' ? 0 : loss;

/** Turns engine output for every position (moves + 1 entries) into a full game review. */
export function reviewGame(game: ParsedGame, evals: PositionEval[], book: OpeningBook): GameReview {
  if (evals.length !== game.moves.length + 1)
    throw new Error(`Expected ${game.moves.length + 1} evaluations, got ${evals.length}`);
  const { bookPlies, opening } = findOpening(game, book);
  let previousLoss = 0;

  const moves = game.moves.map((move, index): MoveReview => {
    const before = evals[index]!;
    const after = evals[index + 1]!;
    const previous = game.moves[index - 1] ?? null;
    const verdict = classifyMove({
      move,
      previous,
      previousLoss,
      before,
      after,
      isBook: move.ply <= bookPlies,
    });
    // Book moves are only glanced at, so their loss is noise; it must not make the next move a Miss.
    previousLoss = lossForAccuracy(verdict);
    return {
      ply: move.ply,
      ...verdict,
      accuracy: moveAccuracy(lossForAccuracy(verdict)),
      evalAfter: after.lines[0].score,
    };
  });

  const cps = evals.map((e) => toCappedCp(e.lines[0].score));
  const statsFor = (color: Color): PlayerStats => {
    const counts = emptyCounts();
    const losses: number[] = [];
    let lost = 0;
    game.moves.forEach((move, i) => {
      if (move.color !== color) return;
      const loss = lossForAccuracy(moves[i]!);
      losses.push(loss);
      counts[moves[i]!.classification]++;
      // Centipawns lost, on the same terms as the label: nothing for book moves and moves that
      // lose nothing, such as the engine's own choice.
      const sign = color === 'white' ? 1 : -1;
      if (loss > 0) lost += Math.max(0, sign * (cps[i]! - cps[i + 1]!));
    });
    return {
      moves: losses.length,
      acpl: losses.length ? lost / losses.length : 0,
      accuracy: gameAccuracy(losses) ?? 100,
      counts,
    };
  };
  const stats: ByColor<PlayerStats> = { white: statsFor('white'), black: statsFor('black') };
  return { moves, evals, stats, opening };
}
