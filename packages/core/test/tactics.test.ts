import { describe, expect, it } from 'vitest';
import { lineMoves, movesFrom } from '../src';
import { bestCapture } from '../src/tactics';

const ucis = (fen: string, square: string) =>
  movesFrom(fen, square)
    .map((move) => move.uci)
    .sort();

describe('bestCapture', () => {
  it('takes only what is legal, and the first of two equal pieces', () => {
    // The knight could take the queen, but the rook on e8 pins it.
    expect(bestCapture('4r2k/8/8/8/3q4/8/4N3/4K3 w - - 0 1')).toBeNull();
    expect(bestCapture('7k/8/8/8/3q4/8/4N3/4K3 w - - 0 1')).toEqual({
      square: 'd4',
      piece: 'q',
      gain: 9,
    });
    // Black's knights both hang. chess.js lists the moves of the rook on a7 first.
    const fen = '7k/R2n4/8/8/8/8/3n4/R1K5 w - - 0 1';
    expect(bestCapture(fen)).toEqual({ square: 'd7', piece: 'n', gain: 3 });
    expect(bestCapture('7k/8/8/2pP4/8/8/8/K7 w - c6 0 2')).toBeNull();
  });
});

describe('movesFrom', () => {
  it('gives only legal moves, and none for the other side or an empty square', () => {
    // The e-file knight is pinned; the king may castle to both sides.
    const fen = '4r2k/8/8/8/8/8/4N3/R3K2R w KQ - 0 1';
    expect(ucis(fen, 'e2')).toEqual([]);
    expect(ucis(fen, 'e1')).toEqual(['e1c1', 'e1d1', 'e1d2', 'e1f1', 'e1f2', 'e1g1']);
    expect(ucis(fen, 'e8')).toEqual([]);
    expect(ucis(fen, 'e4')).toEqual([]);
  });

  it('marks captures, en passant too', () => {
    const fen = 'k7/8/8/3pP3/8/8/8/K7 w - d6 0 2';
    expect(movesFrom(fen, 'e5').map(({ to, capture }) => [to, capture])).toEqual(
      expect.arrayContaining([
        ['e6', false],
        ['d6', true],
      ]),
    );
  });

  it('gives every promotion, and the position after it', () => {
    const fen = '1r5k/P7/8/8/8/8/8/K7 w - - 0 1';
    const moves = movesFrom(fen, 'a7');
    expect(moves.filter((move) => move.to === 'b8' && move.capture)).toHaveLength(4);
    expect(moves).toHaveLength(8);
    for (const move of moves)
      expect(move.fenAfter).toBe(lineMoves(fen, [move.uci], 1)[0]!.fenAfter);
  });
});
