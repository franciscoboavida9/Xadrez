import { describe, expect, it } from 'vitest';
import {
  cutLine,
  describeMove,
  lineMoves,
  parsePgn,
  reviewGame,
  type PositionEval,
  type Score,
} from '../src';

const cp = (value: number): Score => ({ kind: 'cp', cp: value });
const mate = (moves: number, winner: 'white' | 'black'): Score => ({ kind: 'mate', moves, winner });
type Line = [Score, string];

/**
 * Plays the moves from a position and describes the last one. The last lines are the engine's before
 * and after it; earlier positions only need a score.
 */
function details(fen: string, moves: string, lines: Line[]) {
  const game = parsePgn(
    `[SetUp "1"]\n[FEN "${fen}"]\n\n1${fen.includes(' b ') ? '...' : '.'} ${moves} *`,
  );
  const fens = [fen, ...game.moves.map((move) => move.fenAfter)];
  const evals = fens.map((position, i): PositionEval => {
    const [score, pv] = lines[i]!;
    return { fen: position, lines: [{ score, pv: pv.split(' ').filter(Boolean), depth: 16 }] };
  });
  const review = reviewGame(game, evals, {});
  const { classification } = review.moves.at(-1)!;
  const { best, lines: shown, ...texts } = describeMove(game, review, game.moves.length);
  return {
    classification,
    best: best?.san,
    lines: shown.map(({ kind, moves }) => [kind, moves.map((move) => move.san).join(' ')]),
    plies: shown.map((line) => line.moves[0]!.ply),
    ...texts,
  };
}

const cut = (fen: string, uci: string, side: 'white' | 'black', start?: number) => {
  const { moves, gain } = cutLine(lineMoves(fen, uci.split(' ').filter(Boolean), 1), side, start);
  return [moves.map((move) => move.san).join(' '), gain];
};

const QUIET = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const FORK = 'r4rk1/pp3ppp/3R4/8/2q5/2P4Q/PP3b1P/2K1R3 w - - 0 22';
const NOISE = '1r2rk2/3R2Rp/p1p3p1/1p6/8/2P1p2P/PP5P/6K1 w - - 1 36';

describe('the side of the mover', () => {
  it('counts for what Black loses', () => {
    const { classification, explanation } = details('4k3/7p/8/3n4/8/8/8/3RK3 b - - 0 1', 'h6', [
      [cp(0), 'd5f6'],
      [cp(500), 'd1d5'],
    ]);
    expect(classification).toBe('blunder');
    expect(explanation).toBe('Blunder: this loses a knight. Nf6 was best.');
  });
  it('says what a Great move keeps', () => {
    const great = (score: number, second: number) => {
      const game = parsePgn(`[SetUp "1"]\n[FEN "${QUIET}"]\n\n3. Bb5 *`);
      const at = (fen: string, ...lines: Line[]) =>
        ({
          fen,
          lines: lines.map(([s, pv]) => ({ score: s, pv: [pv], depth: 1 })),
        }) as PositionEval;
      const evals = [
        at(QUIET, [cp(score), 'f1b5'], [cp(second), 'f1c4']),
        at(game.moves[0]!.fenAfter, [cp(score), 'g8f6']),
      ];
      return describeMove(game, reviewGame(game, evals, {}), 1).explanation;
    };
    expect(great(400, 0)).toMatch(/keeps the advantage/);
    expect(great(0, -400)).toMatch(/holds the position/);
  });
});

describe('cutLine', () => {
  it('keeps a mate whole, also a longer one than other lines may be', () => {
    const fen = '1r1qk2r/p2pp2p/8/2pb4/3bn1B1/8/PPPB2PP/2KR1R2 b k - 0 21';
    const line = 'd4b2 c1b1 e4d2 d1d2 d5a2 b1a2 d8a5 a2b1 a5a1';
    expect(cut(fen, line, 'black')).toEqual([
      'Bxb2+ Kb1 Nxd2+ Rxd2 Bxa2+ Kxa2 Qa5+ Kb1 Qa1#',
      Infinity,
    ]);
    expect(cut(fen, line, 'white')[1]).toBe(-Infinity);
    // Two rooks chase the king up the board: 11 half-moves, and 13 with a move before it.
    const ladder = 'b1b3 e3e4 a2a4 e4e5 b3b5 e5e6 a4a6 e6e7 b5b7 e7e8 a6a8';
    expect(cut('8/8/8/8/8/4k3/R7/1R4K1 w - - 0 1', ladder, 'white')[1]).toBe(Infinity);
    const longer = `g1h1 d3e3 ${ladder}`;
    expect(cut('8/8/8/8/8/3k4/R7/1R4K1 w - - 0 1', longer, 'white')).toEqual([
      'Kh1 Ke3 Rb3+ Ke4',
      0,
    ]);
  });

  it('stops at the first gain, unless a clearly bigger one follows', () => {
    const fen = 'r1b2r2/ppk1bN2/1qp3Q1/8/4p1P1/1PPP2P1/1P3P2/R3K2R w KQ - 5 22';
    const [, ...line] = 'f7e5 b6f2 e1d1 f2b2 g6g7 b2a1 d1e2 a1b2 e2d1 b2b3'.split(' ');
    const after = lineMoves(fen, ['f7e5'], 1)[0]!.fenAfter;
    expect(cut(after, line.join(' '), 'black')).toEqual(['Qxf2+ Kd1 Qxb2 Qg7 Qxa1+', 7]);
    // A pawn at once and a rook later, or only another pawn later.
    const rook = 'k7/8/8/p7/7r/8/8/R5K1 w - - 0 1';
    expect(cut(rook, 'a1a5 a8b7 a5b5 b7a6 b5b4 h4g4 b4g4', 'white')).toEqual([
      'Rxa5+ Kb7 Rb5+ Ka6 Rb4 Rg4+ Rxg4',
      6,
    ]);
    const pawn = 'k7/8/8/p7/6p1/8/8/R5K1 w - - 0 1';
    expect(cut(pawn, 'a1a5 a8b7 a5b5 b7a6 b5b4 a6a5 b4g4', 'white')).toEqual(['Rxa5+', 1]);
  });

  it('never ends inside an exchange', () => {
    const trade = 'r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    // Not after Bxc6, which is a knight up for one move, and not on the half-move before a capture.
    expect(cut(trade, 'b5c6 d7c6 b1c3 f8d6 d2d3', 'white')).toEqual(['Bxc6 dxc6 Nc3 Bd6', 0]);
    // After a6 the bishop is about to be taken.
    expect(cut(trade, 'e1g1 f8e7 f1e1 a7a6 h2h3 a6b5', 'white')).toEqual([
      'O-O Be7 Re1 a6 h3 axb5',
      -3,
    ]);
    // The engine stops, but the bishop on c6 can still be taken back: nothing is won yet.
    expect(cut(trade, 'b5c6', 'white')).toEqual(['Bxc6', 0]);
    expect(cut(trade, 'e1g1 f8e7 f1e1 a7a6 b5c6 d7c6', 'white')).toEqual([
      'O-O Be7 Re1 a6 Bxc6 dxc6',
      0,
    ]);
  });

  it('counts the exchange that was already going on', () => {
    const fen = '4k3/8/4p3/3N4/8/8/8/4K3 b - - 0 1';
    // Only taking back the knight that was lost a move earlier wins nothing.
    expect(cut(fen, 'e6d5 e1d2 e8d7 d2d3', 'black')).toEqual(['exd5', 3]);
    expect(cut(fen, 'e6d5 e1d2 e8d7 d2d3', 'black', -3)).toEqual(['exd5 Kd2 Kd7 Kd3', 0]);
  });

  it('counts a promotion, and pieces for Black', () => {
    expect(cut('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7a8q h7g7 a1b1', 'white')).toEqual(['a8=Q', 8]);
    expect(cut('k7/8/8/8/8/8/p6K/8 b - - 0 1', 'a2a1n h2g2', 'black')).toEqual(['a1=N', 2]);
  });

  it('takes short lines and lines without moves', () => {
    expect(cut(QUIET, 'f1b5', 'white')).toEqual(['Bb5', 0]);
    expect(cut(QUIET, 'f1b5 a7a6 b5a4', 'white')).toEqual(['Bb5 a6 Ba4', 0]);
    expect(cut(QUIET, '', 'white')).toEqual(['', 0]);
  });
});

describe('the lines of a move', () => {
  it('shows how the opponent wins a rook with a fork', () => {
    const { lines, plies, best, explanation } = details(FORK, 'Re5', [
      [cp(-651), 'e1f1 f2c5 d6d1 f8e8 d1e1 g7g6'],
      [cp(-1010), 'c4f4 c1c2 f4e5 d6d2 e5e4'],
    ]);
    expect(lines).toEqual([
      ['played', 'Qf4+ Kc2 Qxe5'],
      ['best', 'Rf1 Bc5 Rdd1 Rfe8'],
    ]);
    expect(plies).toEqual([2, 1]);
    expect(best).toBe('Rf1');
    expect(explanation).toBe('Inaccuracy: this loses a rook. Rf1 was best.');
  });

  it('shows a missed mate without the line that says nothing', () => {
    const { classification, lines, explanation } = details(NOISE, 'Rxh7', [
      [mate(1, 'white'), 'd7f7'],
      [cp(20), 'f8g8 g1f1 b5b4 c3c4 b4b3'],
    ]);
    expect(classification).toBe('blunder');
    // After Rxh7 White is even a pawn up.
    expect(lines).toEqual([['best', 'Rdf7#']]);
    expect(explanation).toBe('Blunder: Rdf7# was mate in 1 move.');
  });

  it('shows a fight that goes on up to the piece taken back, without claiming a gain', () => {
    const fen = 'r2q1rk1/pppbn1bp/3p2p1/4pp2/2nPPB2/2P2N2/PPB2PPP/RNQ1R1K1 w - - 0 13';
    const evals: Line[] = [
      [cp(155), 'b2b3 c4b6 f4g5 h7h6'],
      [cp(-180), 'e5f4 d2c4 f5e4 e1e4 d6d5 e4e7 d8e7 c4e5 g7e5 f3e5 a8e8'],
      [cp(60), 'f3d2 e5f4 e4f5 e7f5'],
    ];
    const fight = 'exf4 Nxc4 fxe4 Rxe4 d5 Rxe7 Qxe7';
    expect(details(fen, 'Nbd2', evals)).toMatchObject({
      classification: 'blunder',
      lines: [
        ['played', fight],
        ['best', 'b3 Nb6 Bg5 h6'],
      ],
      explanation: 'Blunder: this turns a balanced position into a worse position. b3 was best.',
    });
    expect(details(fen, 'Nbd2 Nxd2', evals)).toMatchObject({
      classification: 'miss',
      lines: [['best', fight]],
      explanation: 'Miss: a chance to punish the last move. exf4 was best.',
    });
  });

  it('starts a Miss with the better line', () => {
    const hanging = '4k3/pppp1ppp/8/8/3Nn3/8/PPP2PPP/3RK3 b - - 0 1';
    const quiet = 'a7a6 a2a3 b7b6 b2b3';
    const { classification, lines, explanation } = details(hanging, 'Nc3 Nb5', [
      [cp(0), quiet],
      [cp(500), 'b2c3 e8e7 e1e2 a7a6'],
      [cp(40), 'c3b5 a2a3 b5d6 b2b3'],
    ]);
    expect(classification).toBe('miss');
    expect(lines[0]).toEqual(['best', 'bxc3']);
    expect(explanation).toBe('Miss: bxc3 would have won a knight.');
  });

  it('leaves out a line whose material says the opposite, if the other one is there', () => {
    // The knight takes a pawn, and the attack that follows wins nothing back.
    const pawn = '4k3/ppp2ppp/8/4p3/8/5N2/PPP2PPP/4K3 w - - 0 1';
    const { lines } = details(pawn, 'Nxe5', [
      [cp(100), 'f3d2 e8e7 e1e2 a7a6'],
      [cp(-300), 'e8e7 e1e2 a7a6 a2a3'],
    ]);
    expect(lines).toEqual([['best', 'Nd2 Ke7 Ke2 a6']]);
  });

  it('continues after a good move, and shows the better one after a fair one', () => {
    const at = (after: number) =>
      details(QUIET, 'Bc4', [
        [cp(50), 'f1b5 a7a6 b5a4 g8f6 e1g1'],
        [cp(after), 'g8f6 d2d3 f8c5 c2c3 d7d6'],
      ]);
    expect(at(50)).toMatchObject({
      classification: 'best',
      lines: [['played', 'Nf6 d3 Bc5 c3']],
      explanation: 'Best move.',
    });
    expect(at(40)).toMatchObject({
      classification: 'excellent',
      lines: [['best', 'Bb5 a6 Ba4 Nf6']],
      explanation: 'Excellent: almost as good as Bb5.',
    });
  });

  it('shows how the second-best move fails after a Great move, first if it loses something', () => {
    // Black attacks the knight on e5, and only Nf3 saves it.
    const fen = '4k3/ppp3pp/3p4/4N3/8/8/PPP2PPP/4K3 w - - 0 1';
    const game = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. Nf3 *`);
    const second = (pv: string): PositionEval => ({
      fen,
      lines: [
        { score: cp(0), pv: ['e5f3', 'e8e7', 'e1e2', 'a7a6'], depth: 16 },
        { score: cp(-400), pv: pv.split(' '), depth: 16 },
      ],
    });
    const after: PositionEval = {
      fen: game.moves[0]!.fenAfter,
      lines: [{ score: cp(0), pv: ['e8e7', 'e1e2', 'a7a6', 'a2a3'], depth: 16 }],
    };
    const lines = (before: PositionEval) => {
      const review = reviewGame(game, [before, after], {});
      expect(review.moves[0]!.classification).toBe('great');
      return describeMove(game, review, 1).lines.map(({ kind, moves }) => [
        kind,
        moves.map((move) => move.san).join(' '),
      ]);
    };
    const continuation = ['played', 'Ke7 Ke2 a6 a3'];
    expect(lines(second('a2a3 d6e5 e1e2 e8e7'))).toEqual([['other', 'a3 dxe5'], continuation]);
    expect(lines(second('e5c4 e8e7 e1e2 a7a6'))).toEqual([
      continuation,
      ['other', 'Nc4 Ke7 Ke2 a6'],
    ]);
  });

  it('is worked out again only when an evaluation or the label changes', () => {
    const game = parsePgn(`[SetUp "1"]\n[FEN "${QUIET}"]\n\n3. a3 *`);
    const evaluation = (fen: string, value: number, pv: string): PositionEval => ({
      fen,
      lines: [{ score: cp(value), pv: [pv], depth: 16 }],
    });
    const before = evaluation(QUIET, 50, 'f1b5');
    const after = evaluation(game.moves[0]!.fenAfter, -400, 'g8f6');
    const describeWith = (...evals: PositionEval[]) =>
      describeMove(game, reviewGame(game, evals, {}), 1);
    const first = describeWith(before, after);
    expect(describeWith(before, after)).toBe(first);
    expect(describeWith(evaluation(QUIET, 50, 'f1c4'), after).best?.san).toBe('Bc4');
    expect(describeWith(before, after).lines).not.toEqual([]);
    const review = reviewGame(game, [before, after], {});
    review.moves[0]!.classification = 'book';
    expect(describeMove(game, review, 1).lines).toEqual([]);
  });

  it('has no line when the game is over', () => {
    const { lines, explanation } = details('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'Rd8#', [
      [mate(1, 'white'), 'd1d8'],
      [mate(0, 'white'), ''],
    ]);
    expect(lines).toEqual([]);
    expect(explanation).toBe('Best move: checkmate.');
    // Stalemate: only what should have been played is left.
    const stalemate = details('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'Qf7', [
      [mate(1, 'white'), 'f1f8'],
      [cp(0), ''],
    ]);
    expect(stalemate.lines).toEqual([['best', 'Qf8#']]);
  });
});

describe('explanations', () => {
  const blunder = (fen: string, move: string, before: Line, after: Line) =>
    details(fen, move, [before, after]).explanation;

  it('names a piece only when nothing comes back for it', () => {
    const fen = '4k3/8/3p4/8/4P3/5N2/8/4K3 w - - 0 1';
    expect(blunder(fen, 'Ne5', [cp(400), 'e4e5'], [cp(0), 'd6e5 e1e2'])).toBe(
      'Blunder: this loses a knight. e5 was best.',
    );
    // A knight for a pawn.
    expect(blunder(QUIET, 'Nxe5', [cp(40), 'f1b5'], [cp(-350), 'c6e5 d2d4 e5g6'])).toBe(
      'Blunder: this loses material. Bb5 was best.',
    );
  });

  it('claims nothing that the evaluation does not agree with', () => {
    const fen = '4k3/8/3p4/8/4P3/5N2/8/4K3 w - - 0 1';
    const before: Line = [cp(100), 'e4e5 e8e7 e1e2 e7e6'];
    const { explanation, lines } = details(fen, 'Ne5', [before, [cp(-20), 'd6e5 e1e2']]);
    expect(explanation).toBe('Mistake: this gives up part of the advantage. e5 was best.');
    expect(lines).toEqual([['best', 'e5 Ke7 Ke2 Ke6']]);
    // Hardly an advantage to give up.
    const even = details(fen, 'Ne5', [
      [cp(20), 'e4e5'],
      [cp(-40), 'd6e5 e1e2'],
    ]);
    expect(even.explanation).toContain('this gives up ground.');
  });

  it('names the exchange', () => {
    const fen = '4k3/8/8/2n5/8/3R4/2P5/4K3 w - - 0 1';
    expect(blunder(fen, 'Ke2', [cp(300), 'd3d4'], [cp(-50), 'c5d3 c2d3 e8e7'])).toBe(
      'Blunder: this loses the exchange. Rd4 was best.',
    );
  });

  it('blames a pawn only for a swing that a pawn is worth', () => {
    const fen = '4k3/8/8/4p3/2n5/8/P3P3/4K3 w - - 0 1';
    const taken = (after: number) =>
      blunder(fen, 'e3', [cp(100), 'e2e4'], [cp(after), 'c4e3 e1e2 e3d5 e2d3']);
    expect(taken(-120)).toBe('Mistake: this loses a pawn. e4 was best.');
    expect(taken(-400)).toBe(
      'Blunder: this turns a balanced position into a losing position. e4 was best.',
    );
  });

  it('does not count what was lost before the move', () => {
    // Bxf4 has just won a pawn. Be4 then loses the bishop, not a bishop and a pawn.
    const fen = '3r2k1/4pp1p/N5pb/1p2P3/2p2P2/P4B1P/1Pb3P1/5RK1 b - - 0 23';
    const { explanation, lines } = details(fen, 'Bxf4 Be4', [
      [cp(-390), 'h6f4'],
      [cp(-390), 'a6b4 d8d2 e5e6 f4e3'],
      [cp(-654), 'f4e3 g1h2 c2e4 f1e1 e3f4 g2g3'],
    ]);
    expect(lines[0]).toEqual(['played', 'Be3+ Kh2 Bxe4']);
    expect(explanation).toBe('Mistake: this loses a bishop. Nb4 was best.');
  });

  it('reports mates that were allowed or missed', () => {
    expect(blunder(QUIET, 'a3', [cp(40), 'f1b5'], [mate(2, 'black'), 'd8h4'])).toBe(
      'Blunder: this allows mate in 2. Bb5 was best.',
    );
    expect(blunder(QUIET, 'a3', [mate(1, 'white'), 'f1b5'], [cp(0), 'g8f6'])).toBe(
      'Blunder: Bb5 was mate in 1 move.',
    );
  });

  it('has a text that never names the better move', () => {
    const [fen, quiet] = ['4k3/pppp1ppp/8/8/3Nn3/8/PPP2PPP/3RK3 b - - 0 1', 'a7a6 a2a3 b7b6 b2b3'];
    const missed: Line[] = [
      [cp(0), quiet],
      [cp(500), 'b2c3 e8e7 e1e2 a7a6'],
      [cp(40), 'c3b5 a2a3'],
    ];
    const after: Line = [cp(40), 'g8f6 d2d3 f8c5 c2c3 d7d6'];
    const texts = [
      details(fen, 'Nc3 Nb5', missed),
      details(NOISE, 'Rxh7', [
        [mate(1, 'white'), 'd7f7'],
        [cp(20), 'f8g8 g1f1'],
      ]),
      details(QUIET, 'Bc4', [[cp(50), 'f1b5 a7a6'], after]),
      details(QUIET, 'Bc4', [[cp(75), 'f1b5 a7a6'], after]),
      details(FORK, 'Re5', [
        [cp(-651), 'e1f1 f2c5'],
        [cp(-1010), 'c4f4 c1c2 f4e5 d6d2 e5e4'],
      ]),
      details(QUIET, 'a3', [
        [cp(400), 'f1b5'],
        [cp(0), 'g8f6'],
      ]),
    ];
    expect(texts.map(({ unnamed }) => unnamed)).toEqual([
      'Miss: another move would have won a knight.',
      'Blunder: another move was mate in 1 move.',
      'Excellent: almost as good as the best move.',
      'Good, but another move was a little stronger.',
      'Inaccuracy: this loses a rook.',
      'Blunder: this turns a clear advantage into a balanced position.',
    ]);
    for (const { best, explanation, unnamed } of texts) {
      expect(explanation).toContain(best);
      expect(unnamed).not.toContain(best);
    }
  });

  it('says what a brilliant move offers', () => {
    const opera = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
    const game = parsePgn(`[SetUp "1"]\n[FEN "${opera}"]\n\n16. Qb8+ *`);
    const evals: PositionEval[] = [
      {
        fen: opera,
        lines: [
          { score: mate(2, 'white'), pv: ['b3b8', 'd7b8', 'd1d8'], depth: 16 },
          { score: cp(-20), pv: ['b3e6'], depth: 16 },
        ],
      },
      {
        fen: game.moves[0]!.fenAfter,
        lines: [{ score: mate(1, 'white'), pv: ['d7b8', 'd1d8'], depth: 16 }],
      },
    ];
    const { explanation, lines } = describeMove(game, reviewGame(game, evals, {}), 1);
    expect(explanation).toBe('Brilliant: offers the queen for a forced mate.');
    expect(lines.map((line) => line.moves.map((move) => move.san))).toEqual([['Nxb8', 'Rd8#']]);
  });
});
