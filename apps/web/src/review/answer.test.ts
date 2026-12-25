import { describe, expect, it } from 'vitest';
import { describeMove, parsePgn, reviewGame, type PositionEval } from '@chess-review/core';
import { answerOf } from './answer';
import type { OnBoard } from './useReview';

/** White hangs the queen on move 3; Black takes it, or misses it. */
function played(reply: 'hxg6' | 'd6', ply: number): OnBoard {
  const game = parsePgn(`1. e4 e5 2. Qh5 Nc6 3. Qg6 ${reply} *`);
  const evals = (
    [
      ['e2e4', 30],
      ['e7e5', 30],
      ['g1f3', 30],
      ['b8c6', 0],
      ['f1c4', 0],
      ['h7g6', -900],
      ['h2h3', reply === 'd6' ? 0 : -900],
    ] as const
  ).map(([pv, cp], i): PositionEval => ({
    fen: i ? game.moves[i - 1]!.fenAfter : game.initialFen,
    lines: [{ score: { kind: 'cp', cp }, pv: [pv], depth: 16 }],
  }));
  const review = reviewGame(game, evals, {});
  return {
    move: game.moves[ply - 1]!,
    review: { ...review.moves[ply - 1]!, ...describeMove(game, review, ply) },
    score: evals[ply]!.lines[0].score,
  };
}

describe('the better move', () => {
  it('is named when it may be shown', () => {
    const { better, named, line, explanation } = answerOf(played('d6', 6), true);
    expect(better?.san).toBe('hxg6');
    expect(named).toBe(better);
    expect(line?.kind).toBe('best');
    expect(explanation).toContain('hxg6');
  });

  it('is known only to the Best button otherwise', () => {
    for (const [ply, san] of [
      [5, 'Bc4'],
      [6, 'hxg6'],
    ] as const) {
      const { better, ...rest } = answerOf(played('d6', ply), false);
      expect(better?.san).toBe(san);
      expect(rest.named).toBeNull();
      expect(rest.explanation).not.toBe('');
      expect(rest.line?.kind).not.toBe('best');
      expect(JSON.stringify(rest)).not.toContain(`"san":"${san}"`);
      expect(rest.explanation).not.toContain(san);
    }
  });

  it('is not there when it was played, in the opening book, or before the label', () => {
    const best = played('hxg6', 6);
    expect(answerOf(best, true)).toMatchObject({ better: null, named: null });
    const miss = played('d6', 6);
    const book: OnBoard = { ...miss, review: { ...miss.review!, classification: 'book' } };
    expect(answerOf(book, true).better).toBeNull();
    expect(answerOf({ ...miss, review: null }, false)).toEqual({
      better: null,
      named: null,
      line: undefined,
      explanation: '',
    });
  });
});
