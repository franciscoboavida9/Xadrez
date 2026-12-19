import { PIECE_NAME } from './board';
import { CONFIG } from './config';
import { bestCapture, lineToSan, sacrificeOf } from './tactics';
import { winPercent } from './winprob';
import type {
  Classification,
  GameReview,
  MoveDetails,
  ParsedGame,
  ParsedMove,
  PositionEval,
} from './types';

export interface ExplainInput {
  move: ParsedMove;
  before: PositionEval;
  after: PositionEval;
  bestMove: { uci: string; san: string } | null;
  classification: Classification;
  winBefore: number;
  winAfter: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What went wrong with a losing move, as the end of a sentence. Null if nothing concrete shows. */
function problem(input: ExplainInput): string | null {
  const { move, before, after, bestMove } = input;
  const scoreBefore = before.lines[0].score;
  const scoreAfter = after.lines[0].score;

  if (scoreAfter.kind === 'mate' && scoreAfter.winner !== move.color)
    if (scoreBefore.kind !== 'mate' || scoreBefore.winner === move.color)
      return `this allows mate in ${scoreAfter.moves}`;
  if (
    scoreBefore.kind === 'mate' &&
    scoreBefore.winner === move.color &&
    !(scoreAfter.kind === 'mate' && scoreAfter.winner === move.color) &&
    bestMove
  )
    return `${bestMove.san} was mate in ${plural(scoreBefore.moves, 'move')}`;

  // Trust a hanging piece only when the engine's own reply is the capture.
  const reply = after.lines[0].pv[0];
  const threat = bestCapture(move.fenAfter);
  if (threat && reply && reply.slice(2, 4) === threat.square && threat.gain >= 1) {
    const taken = move.captured ? ` after taking the ${PIECE_NAME[move.captured]}` : '';
    if (threat.gain >= 2 || threat.piece === 'p')
      return `this leaves the ${PIECE_NAME[threat.piece]} on ${threat.square} to be won${taken}`;
  }
  const missed = bestCapture(move.fenBefore);
  if (missed && bestMove && bestMove.uci.slice(2, 4) === missed.square && missed.gain >= 1)
    return `${bestMove.san} would have won ${missed.gain >= 2 ? 'material' : 'a pawn'}`;
  return null;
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

/** Great because everything else is much worse, not because it answers a mistake. */
const isOnlyMove = ({ move, before, winBefore }: ExplainInput): boolean => {
  const second = before.lines[1];
  const gap = second ? (winBefore - winPercent(second.score, move.color)) / 100 : 0;
  return gap >= CONFIG.great.minGapToSecond;
};

/** Short, template-based explanation of a move. */
export function explain(input: ExplainInput): string {
  const { move, after, bestMove, classification, winBefore, winAfter } = input;
  const better = bestMove ? ` ${bestMove.san} was best.` : '';
  switch (classification) {
    case 'book':
      return 'Book move.';
    case 'brilliant': {
      const sacrifice = sacrificeOf(move);
      const piece = sacrifice ? PIECE_NAME[sacrifice.piece] : 'material';
      const score = after.lines[0].score;
      const goal =
        score.kind === 'mate' && score.winner === move.color ? 'a forced mate' : standing(winAfter);
      return `Brilliant: offers the ${piece} for ${goal}.`;
    }
    case 'great':
      if (!isOnlyMove(input)) return 'Great: the best answer to a mistake.';
      return winBefore >= CONFIG.great.winningAbove
        ? 'Great: the only move that keeps the advantage.'
        : 'Great: the only move that holds the position.';
    case 'best':
      return after.lines[0].score.kind === 'mate' && after.lines[0].score.moves === 0
        ? 'Best move: checkmate.'
        : 'Best move.';
    case 'excellent':
      return `Excellent: almost as good as ${bestMove?.san ?? 'the best move'}.`;
    case 'good':
      return `Good, but ${bestMove?.san ?? 'another move'} was a little stronger.`;
    case 'miss': {
      const why = problem(input);
      return why
        ? `Miss: ${why}.${why.includes(bestMove?.san ?? '\0') ? '' : better}`
        : `Miss: a chance to punish the last move.${better}`;
    }
    default: {
      const label = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }[
        classification
      ];
      const why = problem(input);
      if (why) return `${label}: ${why}.${bestMove && why.includes(bestMove.san) ? '' : better}`;
      const [from, to] = [standing(winBefore), standing(winAfter)];
      return from === to
        ? `${label}: this gives up ${winBefore >= 50 ? 'part of the advantage' : 'more ground'}.${better}`
        : `${label}: this turns ${from} into ${to}.${better}`;
    }
  }
}

/** Best move, engine line and explanation for one reviewed move. */
export function describeMove(game: ParsedGame, review: GameReview, ply: number): MoveDetails {
  const move = game.moves[ply - 1]!;
  const { classification, winBefore, winAfter } = review.moves[ply - 1]!;
  const before = review.evals[ply - 1]!;
  const after = review.evals[ply]!;
  const { pv } = before.lines[0];
  const bestLine = lineToSan(before.fen, pv);
  const bestMove = pv[0] && bestLine[0] ? { uci: pv[0], san: bestLine[0] } : null;
  return {
    bestMove,
    bestLine,
    explanation: explain({ move, before, after, bestMove, classification, winBefore, winAfter }),
  };
}
