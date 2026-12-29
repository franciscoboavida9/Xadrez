import { PIECE_NAME, PIECE_VALUE } from './board';
import { CONFIG } from './config';
import { lineMoves } from './pgn';
import { cutLine, LINE_LENGTH, materialGain, sacrificeOf } from './tactics';
import {
  otherColor,
  type Classification,
  type Color,
  type GameReview,
  type Line,
  type MoveDetails,
  type MoveReview,
  type ParsedGame,
  type ParsedMove,
  type PositionEval,
} from './types';
import { CP_CEILING, toCappedCp } from './winprob';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Input {
  move: ParsedMove;
  /** The captures just before the move: an exchange that was still going on. */
  exchange: ParsedMove[];
  before: PositionEval;
  after: PositionEval;
}

/** A line and what it says about the move. */
interface Reason extends Line {
  /** It mates, or wins material that the evaluation agrees with. */
  fits: boolean;
  /** Its material tells another story than the evaluation. */
  misleads: boolean;
  /** What it wins, in words, if that is sure enough to say. */
  prize: string | null;
}

/**
 * What `side` wins in these moves, once equal pieces are traded off. Null for pawns that are worth
 * much less than the `swing` in the evaluation (centipawns): there must be more to it.
 */
function prizeOf(moves: ParsedMove[], side: Color, swing: number): string | null {
  const taken = (by: Color) =>
    moves.flatMap(({ color, captured }) => (color === by && captured ? [captured] : []));
  const won = taken(side);
  const lost = taken(otherColor(side)).filter((piece) => {
    let trade = won.indexOf(piece);
    if (trade < 0) trade = won.findIndex((other) => PIECE_VALUE[other] === PIECE_VALUE[piece]);
    if (trade >= 0) won.splice(trade, 1);
    return trade < 0;
  });
  const total = materialGain(moves, side);
  const [first] = won;
  const pawns = lost.length === 0 && won.every((piece) => piece === 'p');
  if (total < 1 || ((pawns || total === 1) && total * 100 < swing * 0.4)) return null;
  if (!first || moves.some(({ promotion }) => promotion)) return 'material';
  if (pawns) return total === 1 ? 'a pawn' : plural(total, 'pawn');
  if (won.length === 1 && lost.length === 0) return `a ${PIECE_NAME[first]}`;
  const exchange = won.join() === 'r' && lost.length === 1 && total === 2;
  return exchange ? 'the exchange' : 'material';
}

/** The part of an engine line worth showing, and what it says about the move. */
function reasonFrom(kind: Line['kind'], side: Color, input: Input): Reason {
  const { move, exchange, before, after } = input;
  const [best, second] = before.lines;
  const played = kind === 'played';
  const { pv } = { played: after.lines[0], best, other: second! }[kind];
  const start = played ? [move] : [];
  const line = lineMoves(
    played ? after.fen : before.fen,
    pv.slice(0, LINE_LENGTH),
    move.ply + start.length,
  );
  const earlier = materialGain(exchange, side);
  const { moves, gain } = cutLine(line, side, earlier + materialGain(start, side));

  const from = toCappedCp(best.score);
  const to = toCappedCp((kind === 'other' ? second! : after.lines[0]).score);
  const swing = move.color === 'white' ? from - to : to - from;
  const decided = Math.max(Math.abs(from), Math.abs(to)) >= CP_CEILING * 0.9;
  // What follows a good move changes nothing in the evaluation, so there is nothing to compare.
  const compared = !played || side !== move.color;
  const fits = compared && (gain === Infinity || (gain >= 1 && (decided || swing >= gain * 50)));
  // Material that was won before the move is not this line's doing.
  const counted = [...(earlier > 0 ? [] : exchange), ...start, ...moves];
  return {
    kind,
    moves,
    fits,
    misleads: compared && !fits && (gain >= 1 || Math.max(gain, gain - earlier) <= -1),
    prize: fits && gain < Infinity ? prizeOf(counted, side, swing) : null,
  };
}

/** The lines worth showing for a move, the one that explains it best first. */
function reasonsFor(classification: Classification, input: Input): Reason[] {
  const mover = input.move.color;
  const opponent = otherColor(mover);
  const from = (kind: Line['kind'], side: Color) => reasonFrom(kind, side, input);
  const reasons = {
    book: () => [],
    brilliant: () => [from('played', mover)],
    great: () => [from('played', mover), from('other', opponent)],
    best: () => [from('played', mover)],
    forced: () => [from('played', mover)],
    excellent: () => [from('best', mover)],
    good: () => [from('best', mover)],
    inaccuracy: () => [from('played', opponent), from('best', mover)],
    mistake: () => [from('played', opponent), from('best', mover)],
    miss: () => [from('best', mover), from('played', opponent)],
    blunder: () => [from('played', opponent), from('best', mover)],
  }[classification]();
  // Stable, so the order only changes when the second line is the only one that fits.
  reasons.sort((a, b) => Number(b.fits) - Number(a.fits));
  // A finished game has no line.
  const shown = reasons.filter(({ moves }) => moves.length > 0);
  const honest = shown.filter(({ misleads }) => !misleads);
  return honest.length > 0 ? honest : shown.slice(0, 1);
}

/** What went wrong with a losing move, as the end of a sentence. Null if nothing concrete shows. */
function problem(
  { move, before, after }: Input,
  best: ParsedMove | null,
  reasons: Reason[],
): string | null {
  const scoreBefore = before.lines[0].score;
  const scoreAfter = after.lines[0].score;

  if (scoreAfter.kind === 'mate' && scoreAfter.winner !== move.color)
    if (scoreBefore.kind !== 'mate' || scoreBefore.winner === move.color)
      return `this allows mate in ${scoreAfter.moves}`;
  if (
    scoreBefore.kind === 'mate' &&
    scoreBefore.winner === move.color &&
    !(scoreAfter.kind === 'mate' && scoreAfter.winner === move.color)
  )
    return `${best?.san ?? 'another move'} was mate in ${plural(scoreBefore.moves, 'move')}`;

  const reason = reasons.find(({ prize }) => prize);
  if (!reason) return null;
  return reason.kind === 'played'
    ? `this loses ${reason.prize}`
    : `${best ? reason.moves[0]!.san : 'another move'} would have won ${reason.prize}`;
}

const standing = (win: number): string =>
  win >= 90
    ? 'a winning position'
    : win >= 65
      ? 'a clear advantage'
      : win >= 45
        ? 'a balanced position'
        : win >= 25
          ? 'a worse position'
          : 'a losing position';

/** Short, template-based explanation of a move. Without `best` it names no better one. */
function explain(
  { classification, winBefore, winAfter }: MoveReview,
  input: Input,
  best: ParsedMove | null,
  reasons: Reason[],
): string {
  const better = best ? ` ${best.san} was best.` : '';
  /** The problem and the best move, which some problems already start with. */
  const reason = () => {
    const why = problem(input, best, reasons);
    return why && `${why}.${best && why.startsWith(best.san) ? '' : better}`;
  };
  switch (classification) {
    case 'book':
      return 'Book move.';
    case 'forced':
      return 'Forced move.';
    case 'brilliant': {
      const sacrifice = sacrificeOf(input.move);
      const piece = sacrifice ? PIECE_NAME[sacrifice.piece] : 'material';
      const score = input.after.lines[0].score;
      const goal =
        score.kind === 'mate' && score.winner === input.move.color
          ? 'a forced mate'
          : standing(winAfter);
      return `Brilliant: offers the ${piece} for ${goal}.`;
    }
    case 'great':
      return winBefore >= CONFIG.great.winningAbove
        ? 'Great: the only move that keeps the advantage.'
        : 'Great: the only move that holds the position.';
    case 'best':
      return input.after.lines[0].score.kind === 'mate' && input.after.lines[0].score.moves === 0
        ? 'Best move: checkmate.'
        : 'Best move.';
    case 'excellent':
      return `Excellent: almost as good as ${best?.san ?? 'the best move'}.`;
    case 'good':
      return `Good, but ${best?.san ?? 'another move'} was a little stronger.`;
    case 'miss':
      return `Miss: ${reason() ?? `a chance to punish the last move.${better}`}`;
    default: {
      const label = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }[
        classification
      ];
      const why = reason();
      if (why) return `${label}: ${why}`;
      const [from, to] = [standing(winBefore), standing(winAfter)];
      const what =
        winBefore >= 55 ? 'part of the advantage' : winBefore >= 50 ? 'ground' : 'more ground';
      return from === to
        ? `${label}: this gives up ${what}.${better}`
        : `${label}: this turns ${from} into ${to}.${better}`;
    }
  }
}

/** By the evaluation after the move, with the other things the details depend on. */
const described = new WeakMap<
  PositionEval,
  { before: PositionEval; classification: Classification; details: MoveDetails }
>();

/**
 * Best move, lines to show and explanation for one reviewed move. Kept for as long as its two
 * evaluations and its label stay the same: a running analysis asks again with every result.
 */
export function describeMove(game: ParsedGame, review: GameReview, ply: number): MoveDetails {
  const move = game.moves[ply - 1]!;
  const verdict = review.moves[ply - 1]!;
  const { classification } = verdict;
  const before = review.evals[ply - 1]!;
  const after = review.evals[ply]!;
  const known = described.get(after);
  if (known?.before === before && known.classification === classification) return known.details;

  const earlier = game.moves.slice(0, ply - 1);
  const exchange = earlier.slice(earlier.findLastIndex(({ captured }) => !captured) + 1);
  const input = { move, exchange, before, after };
  const best = lineMoves(before.fen, before.lines[0].pv.slice(0, 1), ply)[0] ?? null;
  const reasons = reasonsFor(classification, input);
  const details = {
    best,
    lines: reasons.map(({ kind, moves }) => ({ kind, moves })),
    explanation: explain(verdict, input, best, reasons),
    unnamed: explain(verdict, input, null, reasons),
  };
  described.set(after, { before, classification, details });
  return details;
}
