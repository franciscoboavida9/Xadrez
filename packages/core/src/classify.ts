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
 * The mover's win chances before and after the move, and the share of them (0-1) the move gives
 * up. The engine's own choice loses nothing: any difference is search noise. Walking into a short
 * mate (`intoMate`) costs at least what a Mistake does, so the accuracy agrees with the label.
 */
function measure(move: ParsedMove, before: PositionEval, after: PositionEval, intoMate: boolean) {
  const best = before.lines[0];
  const winBefore = winPercent(best.score, move.color);
  const winAfter =
    best.pv[0] === move.uci
      ? winBefore
      : Math.min(winBefore, winPercent(after.lines[0].score, move.color));
  const loss = Math.max((winBefore - winAfter) / 100, intoMate ? CONFIG.loss.inaccuracy : 0);
  return { winBefore, winAfter, loss };
}

/** Share of winning chances (0-1) the move gives up. */
export const moveLoss = (move: ParsedMove, before: PositionEval, after: PositionEval) =>
  measure(move, before, after, allowsMate(move, before, after)).loss;

/** The only legal move, which is always the engine's choice too. */
export const isForced = (move: ParsedMove, { lines: [best] }: PositionEval): boolean =>
  best.pv[0] === move.uci && new Chess(move.fenBefore).moves().length === 1;

/** The move offers material, and not only because the king had to step out of check. */
const offersMaterial = (move: ParsedMove): boolean =>
  !move.promotion &&
  (sacrificeOf(move)?.net ?? 0) >= CONFIG.brilliant.minSacrifice &&
  !(move.piece === 'k' && inCheck(move));

/**
 * Whether a move can only be judged by knowing the second-best one: it was the engine's choice,
 * and nothing known so far rules out Great or Brilliant. Those rules are the only ones that read
 * the second line of such a move, so leaving it out elsewhere changes no label. A change to this
 * function, or to a setting it reads that `searchKey` leaves out, needs a higher
 * `CONFIG.search.version`.
 */
export function needsSecondLine(
  move: ParsedMove,
  previous: ParsedMove | null,
  { lines: [best] }: PositionEval,
): boolean {
  const win = winPercent(best.score, move.color);
  if (best.pv[0] !== move.uci || isRecapture(move, previous) || win < CONFIG.great.losingBelow)
    return false;
  return !isObvious(move) || (win >= CONFIG.brilliant.minWinAfter && offersMaterial(move));
}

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
  const intoMate = allowsMate(move, before, after);
  const { winBefore, winAfter, loss: drop } = measure(move, before, after, intoMate);
  const limits = CONFIG.loss;
  // Opening theory is perfect play. Its positions only get a glance, so their loss is mostly noise.
  const loss = isBook ? 0 : drop;
  const result = (classification: Classification) => ({
    classification,
    loss,
    winBefore,
    winAfter,
  });

  if (isBook) return result('book');
  if (intoMate && loss <= limits.inaccuracy) return result('mistake');
  // Win chances treat a mate like +10, so a move that keeps +12 would lose nothing. A short mate
  // given up is a missed chance, unless the move is bad enough for a worse label of its own.
  if (missesMate(move, before, after) && loss <= limits.inaccuracy) return result('miss');

  const recapture = isRecapture(move, previous);
  if ((second || !isBest) && !recapture && loss <= CONFIG.brilliant.maxLoss) {
    const alternative = second && isBest ? winPercent(second.score, pov) : winBefore;
    if (
      winAfter >= CONFIG.brilliant.minWinAfter &&
      alternative <= CONFIG.brilliant.maxAlternativeWin &&
      offersMaterial(move)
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
  // The best answer to a big mistake, unless there was nothing else to play.
  if (
    isBest &&
    !recapture &&
    previousLoss > CONFIG.great.afterLoss &&
    new Chess(move.fenBefore).moves().length > 1
  )
    return result('great');
  if (isBest || loss <= bestMargin) return result('best');

  const { miss } = CONFIG;
  if (
    previousLoss >= miss.minOpponentLoss &&
    loss >= miss.minLoss &&
    loss >= previousLoss * miss.minGiveBack &&
    winBefore >= miss.minWinBefore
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
    // A book move loses nothing, so it cannot make the next move a Miss.
    previousLoss = verdict.loss;
    return {
      ply: move.ply,
      ...verdict,
      accuracy: moveAccuracy(verdict.loss),
      evalAfter: after.lines[0].score,
    };
  });

  const cps = evals.map((e) => toCappedCp(e.lines[0].score));
  const statsFor = (color: Color): PlayerStats => {
    const counts = emptyCounts();
    const losses: number[] = [];
    let own = 0;
    let lost = 0;
    game.moves.forEach((move, i) => {
      if (move.color !== color) return;
      const loss = moves[i]!.loss;
      own++;
      // Like chess.com, moves without a choice count for neither the accuracy nor the totals.
      if (!isForced(move, evals[i]!)) {
        losses.push(loss);
        counts[moves[i]!.classification]++;
      }
      // Centipawns lost, on the same terms as the label: nothing for book moves and moves that
      // lose nothing, such as the engine's own choice.
      const sign = color === 'white' ? 1 : -1;
      if (loss > 0) lost += Math.max(0, sign * (cps[i]! - cps[i + 1]!));
    });
    return {
      moves: own,
      acpl: own ? lost / own : 0,
      accuracy: gameAccuracy(losses) ?? 100,
      counts,
    };
  };
  const stats: ByColor<PlayerStats> = { white: statsFor('white'), black: statsFor('black') };
  return { moves, evals, stats, opening };
}
