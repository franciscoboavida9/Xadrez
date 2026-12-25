import { describe, expect, it } from 'vitest';
import {
  describeMove,
  lineMoves,
  parsePgn,
  reviewGame,
  type Classification,
  type PositionEval,
} from '@chess-review/core';
import { showLine, START, toGame, toStep, viewOf, type Place } from './place';
import { canRetry, leaveRetry, moveAround, playTry, retryView, startRetry } from './retry';
import type { OnBoard } from './useReview';

/** White hangs the queen on move 3, and Black does not take it. */
const game = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Qg6 d6 *');
const fens = [game.initialFen, ...game.moves.map((move) => move.fenAfter)];
/** The best move of each position, and how good it is for White. */
const evals = (
  [
    ['e2e4', 30],
    ['e7e5', 30],
    ['g1f3', 30],
    ['b8c6', 0],
    ['f1c4', 0],
    ['h7g6', -900],
    ['h2h3', 0],
  ] as const
).map(([pv, cp], i): PositionEval => ({
  fen: fens[i]!,
  lines: [{ score: { kind: 'cp', cp }, pv: [pv], depth: 16 }],
}));
const review = reviewGame(game, evals, {});

/** What the page knows of the board, if a move of a line got this label. */
function onBoard(place: Place, label?: Classification): OnBoard {
  const { shown } = viewOf(game, place);
  const ply = place.line ? 5 : place.ply;
  const verdict = review.moves[ply - 1];
  const known = verdict && (!place.line || label);
  return {
    move: shown,
    review: known
      ? { ...verdict, ...describeMove(game, review, ply), ...(label && { classification: label }) }
      : null,
    score: { kind: 'cp', cp: 777 },
  };
}
const view = (place: Place, label?: Classification) =>
  retryView(review, place, onBoard(place, label))!;
const start = startRetry(game, toGame(game, START, 5), 5);

describe('a retry', () => {
  it('is offered after a bad move only', () => {
    const at = toGame(game, START, 5);
    for (const type of ['inaccuracy', 'mistake', 'miss', 'blunder'] as const)
      expect(canRetry(at, type)).toBe(true);
    for (const type of ['good', 'book', 'best', undefined] as const)
      expect(canRetry(at, type)).toBe(false);
  });

  it('is not offered while they look or in a line, and again after the same bad move', () => {
    expect(canRetry(start, 'blunder')).toBe(false);
    expect(canRetry(playTry(game, start, 'g1f3'), 'blunder')).toBe(false);
    expect(canRetry(playTry(game, start, 'h5g6'), 'blunder')).toBe(true);
  });

  it('does not wait for an engine that failed', () => {
    const other = playTry(game, start, 'g1f3');
    const { status, on } = retryView(review, other, onBoard(other), true)!;
    expect(status).toBe('failed');
    expect(on.review).toBeNull();
    // What is known already does not need the engine.
    expect(retryView(review, other, onBoard(other, 'great'), true)!.status).toBe('solved');
    const best = playTry(game, start, 'f1c4');
    expect(retryView(review, best, onBoard(best), true)!.status).toBe('solved');
    expect(retryView(review, start, onBoard(start), true)!.status).toBe('looking');
  });

  it('shows the position before the move, and nothing that gives the answer away', () => {
    expect(viewOf(game, start).fen).toBe(fens[4]);
    const { status, hint, on } = view(start);
    expect({ status, hint }).toEqual({ status: 'looking', hint: '' });
    // The opponent's verdict is gone, and the score is the one after the game's move.
    expect(on).toEqual({ move: game.moves[3], review: null, score: { kind: 'cp', cp: -900 } });
    expect(viewOf(game, start).tries).toEqual([]);
  });

  it('knows the best move at once', () => {
    const best = playTry(game, start, 'f1c4');
    expect(view(best).status).toBe('solved');
    expect(view(best).on.score).toEqual({ kind: 'cp', cp: 777 });
  });

  it('waits for the label of any other move', () => {
    const other = playTry(game, start, 'g1f3');
    expect(view(other).status).toBe('checking');
    for (const label of ['brilliant', 'great', 'best', 'excellent', 'book'] as const)
      expect(view(other, label).status).toBe('solved');
    for (const label of ['good', 'inaccuracy', 'mistake', 'miss', 'blunder'] as const)
      expect(view(other, label).status).toBe('wrong');
  });

  it('keeps the answer to itself after a wrong try', () => {
    const { on } = view(playTry(game, start, 'g1f3'), 'mistake');
    expect(on.review).toMatchObject({
      classification: 'mistake',
      best: null,
      lines: [],
      explanation: '',
      unnamed: '',
    });
    expect(on.score).toEqual({ kind: 'cp', cp: -900 });
  });

  it('takes the same bad move for a wrong try', () => {
    const same = playTry(game, start, 'h5g6');
    expect(same).toMatchObject({ ply: 5, line: null, retry: { ply: 5 } });
    expect(view(same)).toMatchObject({ status: 'wrong', on: { review: { best: null } } });
    expect(view(startRetry(game, same, 5)).status).toBe('looking');
  });

  it('gives hints: first the piece, then the move', () => {
    const asked = (hints: number) => ({ ...start, retry: { ply: 5, hints } });
    expect([1, 2, 3].map((hints) => view(asked(hints)).hint)).toEqual(['f1', 'f1c4', 'f1c4']);
    // They stay for the next try, and are not for another move.
    const tried = playTry(game, asked(1), 'g1f3');
    expect(view(tried).hint).toBe('');
    expect(view(startRetry(game, tried, 5)).hint).toBe('f1');
    expect(startRetry(game, tried, 3).retry).toEqual({ ply: 3, hints: 0 });
  });

  it('leads back to the move of the game, before and after a try', () => {
    const tried = playTry(game, start, 'g1f3');
    for (const place of [start, tried])
      expect(leaveRetry(game, place)).toMatchObject({ ply: 5, line: null, retry: null });
    expect(leaveRetry(game, tried).tries).toHaveLength(1);
  });

  it('ends when the user plays on from a try', () => {
    const on = playTry(game, playTry(game, start, 'g1f3'), 'g8f6');
    expect(on).toMatchObject({ at: 2, retry: null });
  });

  it('ignores illegal moves', () => {
    expect(playTry(game, start, 'e1e3')).toEqual(start);
  });

  it('lists only the open try, since an earlier one can be the answer', () => {
    const solved = playTry(game, start, 'f1c4');
    const again = playTry(game, startRetry(game, solved, 5), 'g1f3');
    expect(viewOf(game, again).tries).toEqual([again.line]);
    expect(viewOf(game, leaveRetry(game, again)).tries).toHaveLength(2);
  });

  it('works for the first move, and for Black', () => {
    const first = startRetry(game, START, 1);
    expect(viewOf(game, first).fen).toBe(game.initialFen);
    expect(view(playTry(game, first, 'd2d4')).status).toBe('checking');
    const black = startRetry(game, START, 6);
    expect(view(black).status).toBe('looking');
    expect(view(playTry(game, black, 'h7g6')).status).toBe('solved');
    expect(view(playTry(game, black, 'd7d6')).status).toBe('wrong');
  });

  it('tells one promotion from another', () => {
    const pawn = parsePgn('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=N *');
    const [before] = lineMoves(pawn.initialFen, ['a7a8q'], 1);
    const known = [pawn.initialFen, before!.fenAfter].map((fen): PositionEval => ({
      fen,
      lines: [{ score: { kind: 'cp', cp: 900 }, pv: ['a7a8q'], depth: 16 }],
    }));
    const at = startRetry(pawn, START, 1);
    const status = (uci: string) => {
      const place = playTry(pawn, at, uci);
      const on: OnBoard = { move: null, review: null, score: known[0]!.lines[0].score };
      return retryView({ ...review, evals: known }, place, on)!.status;
    };
    expect(['a7a8q', 'a7a8n', 'a7a8r'].map(status)).toEqual(['solved', 'wrong', 'checking']);
  });
});

it('goes on after a wrong try when a move around goes nowhere', () => {
  const wrong = playTry(game, start, 'h5h4');
  expect(moveAround(wrong, (place) => toStep(game, place, Infinity))).toBe(wrong);
  expect(moveAround(wrong, (place) => toStep(game, place, place.at + 1))).toBe(wrong);
  expect(moveAround(wrong, (place) => showLine(place, wrong.line!, 1))).toBe(wrong);
  expect(moveAround(wrong, (place) => toStep(game, place, 0)).retry).toBeNull();
});
