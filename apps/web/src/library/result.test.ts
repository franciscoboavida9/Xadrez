import { expect, it } from 'vitest';
import {
  estimateElo,
  parsePgn,
  reviewGame,
  type OpeningBook,
  type PositionEval,
} from '@chess-review/core';
import { eloPending, resultOf } from './result';

const PGN = '[WhiteElo "800"]\n[BlackElo "900"]\n\n1. f3 e5 2. a3 a6 3. g4 Qh4# 0-1';

it('has the numbers of the summary, and the worst blunder of each player', () => {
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
  const { stats, moves } = reviewGame(game, evals, book);
  const elo = estimateElo({ stats, maia: null, game });

  const result = resultOf(PGN, evals, book, null);
  expect(result.accuracy.white).toBe(stats.white.accuracy);
  expect(result.elo).toEqual({ white: elo.white, black: elo.black });
  expect(result.tooShort).toBe(true);
  expect(moves[3]!.classification).toBe('blunder');
  expect(result.blunder.black).toMatchObject({ move: { san: 'a6' }, loss: moves[3]!.loss });
  // f3 is one too, but g4 lost more.
  expect(moves[0]!.classification).toBe('blunder');
  expect(result.blunder.white).toMatchObject({ move: { san: 'g4' }, score: { cp: -900 } });
});

it('has no Elo without ratings until the rating model is done, but an accuracy', () => {
  const pgn = '1. e4 e5 *';
  const evals = [0, 1, 2].map((): PositionEval => ({
    fen: '',
    lines: [{ score: { kind: 'cp', cp: 0 }, pv: [], depth: 12 }],
  }));
  const waiting = resultOf(pgn, evals, {}, null);
  expect(eloPending(waiting)).toBe(true);
  expect(waiting.accuracy.white).toBeGreaterThan(0);
  const maia = { curves: { white: [-2, -1], black: [-2, -1] }, moves: { white: 1, black: 1 } };
  expect(eloPending(resultOf(pgn, evals, {}, maia))).toBe(false);
});
