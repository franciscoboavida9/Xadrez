import { expect, it } from 'vitest';
import { parsePgn, reviewGame, type OpeningBook, type PositionEval } from '@chess-review/core';
import { resultOf } from './result';

const PGN = '[WhiteElo "800"]\n[BlackElo "900"]\n\n1. f3 e5 2. a3 a6 3. g4 Qh4# 0-1';

it('has the accuracy of the summary', () => {
  const game = parsePgn(PGN);
  const cps = [30, -500, -400, -400, 700, -900];
  const fens = [game.moves[0]!.fenBefore, ...game.moves.map((move) => move.fenAfter)];
  const evals = fens.map((fen, i): PositionEval => ({
    fen,
    lines: [
      {
        score: i === 6 ? { kind: 'mate', winner: 'black', moves: 0 } : { kind: 'cp', cp: cps[i]! },
        pv: [],
        depth: 12,
      },
    ],
  })) as PositionEval[];
  const book: OpeningBook = {};
  const { stats } = reviewGame(game, evals, book);

  expect(resultOf(PGN, evals, book)).toEqual({
    accuracy: { white: stats.white.accuracy, black: stats.black.accuracy },
  });
});
