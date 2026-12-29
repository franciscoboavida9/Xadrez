import { describe, expect, it } from 'vitest';
import {
  boardFromFen,
  classifyMove,
  CONFIG,
  gameAccuracy,
  moveLoss,
  needsSecondLine,
  parsePgn,
  positionKey,
  reviewGame,
  reviewStart,
  sacrificeOf,
  squareIndex,
  staticExchange,
  type PositionEval,
  type Score,
} from '../src';
import book from '../src/openings-data.json';
import type { OpeningBook } from '../src';

const cp = (value: number): Score => ({ kind: 'cp', cp: value });
const evaluation = (fen: string, ...lines: [Score, string][]): PositionEval => ({
  fen,
  lines: lines.map(([score, pv]) => ({ score, pv: pv.split(' ').filter(Boolean), depth: 16 })) as [
    PositionEval['lines'][0],
  ],
});
/** A single move played from a position, with its neighbours' scores. */
function play(
  fen: string,
  san: string,
  before: [Score, string][],
  after: [Score, string],
  extra: { previousLoss?: number; previousCaptureOn?: string } = {},
) {
  const move = parsePgn(
    `[SetUp "1"]\n[FEN "${fen}"]\n\n1${fen.includes(' b ') ? '...' : '.'} ${san} *`,
  ).moves[0]!;
  const previous = extra.previousCaptureOn
    ? { ...move, to: extra.previousCaptureOn, captured: 'n' as const }
    : null;
  const input = {
    move,
    previous,
    previousLoss: extra.previousLoss ?? 0,
    before: evaluation(fen, ...(before as [[Score, string]])),
    after: evaluation(move.fenAfter, after),
    isBook: false,
    forced: false,
  };
  return { ...input, ...classifyMove(input) };
}

const QUIET = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('static exchange evaluation', () => {
  const see = (fen: string, from: string, to: string) =>
    staticExchange(boardFromFen(fen), squareIndex(from), squareIndex(to));
  it('wins a free piece and loses a queen for a defended pawn', () => {
    expect(see('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1', 'd5')).toBe(3);
    expect(see('4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1', 'd1', 'd5')).toBe(-8);
  });
  it('sees through batteries', () => {
    expect(see('3rk3/8/8/3p4/8/8/3R4/3RK3 w - - 0 1', 'd2', 'd5')).toBe(1);
  });
  it('does not let a king take a defended piece', () => {
    expect(see('8/8/2k5/3p4/8/8/8/3RKR2 w - - 0 1', 'd1', 'd5')).toBe(-4);
    expect(see('8/8/2k5/3p4/8/8/3R4/3RK3 w - - 0 1', 'd2', 'd5')).toBe(1);
  });
});

describe('classification by expected points lost', () => {
  it('is Best for the engine’s choice and for any other move that loses next to nothing', () => {
    const at = (san: string, after: number) =>
      play(QUIET, san, [[cp(50), 'f1b5']], [cp(after), 'g8f6']).classification;
    expect(at('Bb5', 20)).toBe('best');
    expect(at('a3', 50)).toBe('best');
    expect(at('a3', 70)).toBe('best');
    expect(at('a3', 47)).toBe('best');
    expect(at('a3', 40)).toBe('excellent');
  });
  const lossOf = (after: number) =>
    play(
      QUIET,
      'a3',
      [
        [cp(50), 'f1b5'],
        [cp(45), 'f1c4'],
      ],
      [cp(after), 'g8f6'],
    ).classification;
  it('follows the published limits', () => {
    expect(lossOf(40)).toBe('excellent');
    expect(lossOf(10)).toBe('good');
    expect(lossOf(-40)).toBe('inaccuracy');
    expect(lossOf(-120)).toBe('mistake');
    expect(lossOf(-400)).toBe('blunder');
  });
  it('calls the top engine move best even if the next search disagrees', () => {
    const r = play(
      QUIET,
      'Bb5',
      [
        [cp(50), 'f1b5'],
        [cp(45), 'f1c4'],
      ],
      [cp(0), 'g8f6'],
    );
    expect(r.classification).toBe('best');
    expect(r.loss).toBe(0);
  });
});

describe('great and miss', () => {
  it('needs an only move that changes the outcome', () => {
    const great = play(
      QUIET,
      'Bb5',
      [
        [cp(20), 'f1b5'],
        [cp(-300), 'f1c4'],
      ],
      [cp(20), 'g8f6'],
    );
    expect(great.classification).toBe('great');
    const stillWinning = play(
      QUIET,
      'Bb5',
      [
        [cp(900), 'f1b5'],
        [cp(400), 'f1c4'],
      ],
      [cp(900), 'g8f6'],
    );
    expect(stillWinning.classification).toBe('best');
  });
  it('flags an unpunished mistake, but not a blunder that loses the game', () => {
    const before: [Score, string][] = [
      [cp(400), 'f1b5'],
      [cp(60), 'f1c4'],
    ];
    expect(play(QUIET, 'a3', before, [cp(30), 'g8f6'], { previousLoss: 0.3 }).classification).toBe(
      'miss',
    );
    expect(
      play(QUIET, 'a3', before, [cp(-500), 'g8f6'], { previousLoss: 0.3 }).classification,
    ).toBe('blunder');
    expect(play(QUIET, 'a3', before, [cp(30), 'g8f6']).classification).toBe('blunder');
  });
});

describe('the borders of the labels', () => {
  const after = (before: number, cpAfter: number, previousLoss = 0) =>
    play(QUIET, 'a3', [[cp(before), 'f1b5']], [cp(cpAfter), 'g8f6'], { previousLoss });
  const best = (score: number, second: number) =>
    play(
      QUIET,
      'Bb5',
      [
        [cp(score), 'f1b5'],
        [cp(second), 'f1c4'],
      ],
      [cp(score), 'g8f6'],
    );

  it('is a Blunder just above a loss of 0.2', () => {
    expect(after(0, -225).classification).toBe('mistake');
    expect(after(0, -240).classification).toBe('blunder');
  });
  it('is Great only when the second-best move costs 0.12, also across a border', () => {
    expect(best(200, 120).classification).toBe('best');
    expect(best(200, 40).classification).toBe('great');
  });
  it('is a Miss only when half of the gift is handed back', () => {
    expect(after(400, 200, 0.2).classification).toBe('miss');
    expect(after(400, 200, 0.5).classification).toBe('mistake');
  });
  it('never gains win chance', () => {
    const { winBefore, winAfter, loss } = after(0, 100);
    expect([winAfter, loss]).toEqual([winBefore, 0]);
  });
});

describe('captures and promotions', () => {
  it('can be Great when it only trades, unless it takes back', () => {
    const only = (extra = {}) =>
      play(
        '3rk3/8/8/8/8/8/8/3RK3 b - - 0 1',
        'Rxd1+',
        [
          [cp(0), 'd8d1'],
          [cp(900), 'e8e7'],
        ],
        [cp(0), 'e1d1'],
        extra,
      ).classification;
    expect(only()).toBe('great');
    expect(only({ previousCaptureOn: 'a3' })).toBe('great');
    expect(only({ previousCaptureOn: 'd1' })).toBe('best');
  });
  it('is never Brilliant for a promotion', () => {
    // The new queen can be taken.
    const r = play(
      '1r4k1/P7/8/8/8/8/8/6K1 w - - 0 1',
      'a8=Q',
      [
        [cp(300), 'a7a8q'],
        [cp(0), 'g1g2'],
      ],
      [cp(300), 'b8a8'],
    );
    expect(sacrificeOf(r.move)).toMatchObject({ piece: 'q' });
    expect(r.classification).not.toBe('brilliant');
  });
});

describe('obvious moves and missed mates', () => {
  const mate = (moves: number, winner: 'white' | 'black' = 'white'): Score => ({
    kind: 'mate',
    moves,
    winner,
  });

  it('does not call taking a hanging queen Great, however bad the alternatives', () => {
    // 1. e4 e5 2. Nf3 Qh4??
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const r = play(
      fen,
      'Nxh4',
      [
        [cp(900), 'f3h4'],
        [cp(0), 'b1c3'],
      ],
      [cp(900), 'g7g5'],
    );
    expect(r.classification).toBe('best');
  });

  it('does not call the only answer to a check Great', () => {
    const fen = '4k3/8/8/8/8/8/8/r3K2R w K - 0 1';
    const r = play(
      fen,
      'Ke2',
      [
        [cp(500), 'e1e2'],
        [mate(1, 'black'), 'e1d2'],
      ],
      [cp(500), 'a1a2'],
    );
    expect(r.classification).toBe('best');
  });

  it('calls giving up a short mate a Miss, even when the position stays won', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    const at = (san: string, before: Score, after: Score) =>
      play(fen, san, [[before, 'd1d8']], [after, 'g8f8']).classification;
    expect(at('Rd7', mate(1), cp(1200))).toBe('miss');
    // A slower mate keeps the win; a long mate given up is often only search noise.
    expect(at('Rd7', mate(1), mate(4))).toBe('best');
    expect(at('Rd7', mate(5), cp(1200))).toBe('best');
    // Bad enough for a label of its own.
    expect(at('Rd7', mate(1), cp(0))).toBe('blunder');
  });
});

describe('needsSecondLine', () => {
  const needs = (fen: string, san: string, best: string, score: Score) => {
    const { move, previous, before } = play(fen, san, [[score, best]], [score, 'a7a6']);
    return needsSecondLine(move, previous, before);
  };

  it('is only for the engine’s choice, in a position that is not lost', () => {
    expect(needs(QUIET, 'Bb5', 'f1b5', cp(30))).toBe(true);
    expect(needs(QUIET, 'Bb5', 'd2d4', cp(30))).toBe(false);
    expect(needs(QUIET, 'Bb5', 'f1b5', cp(-400))).toBe(false);
  });

  it('is not for obvious moves, which are never Great, unless they offer material', () => {
    // Taking a free knight.
    expect(needs('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'Rxd5', 'd1d5', cp(500))).toBe(false);
    // Out of check by leaving the queen to a pawn.
    const check = '6k1/8/8/8/1b6/5p2/4Q1P1/4K3 w - - 0 1';
    expect(needs(check, 'Kd1', 'e1d1', cp(100))).toBe(false);
    // Taking a bishop with the queen left to a pawn.
    const offer = '6k1/8/8/8/1b6/2P2p2/4Q1P1/6K1 w - - 0 1';
    expect(needs(offer, 'cxb4', 'c3b4', cp(500))).toBe(true);
    expect(needs(offer, 'cxb4', 'c3b4', cp(-100))).toBe(false);
  });

  it('is not for a recapture', () => {
    const { move, before } = play(QUIET, 'Nxe5', [[cp(30), 'f3e5']], [cp(30), 'c6e5']);
    expect(needsSecondLine(move, null, before)).toBe(true);
    expect(needsSecondLine(move, { ...move, captured: 'n' }, before)).toBe(false);
  });
});

describe('walking into mate', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  const blackMates = (moves: number): Score => ({ kind: 'mate', moves, winner: 'black' });
  const at = (
    before: Score,
    after: Score,
    {
      best = 'g1f1',
      second,
      isBook = false,
    }: { best?: string; second?: Score; isBook?: boolean } = {},
  ) => {
    const lines: [Score, string][] = [[before, best]];
    if (second) lines.push([second, 'h2h3']);
    const r = play(fen, 'Rd7', lines, [after, 'g8f8']);
    return isBook ? { ...r, ...classifyMove({ ...r, isBook: true }) } : r;
  };

  it('is at least a Mistake for a short mate, even from a lost position', () => {
    // From -9 a mate costs almost nothing in win chances. chess.com calls such moves Mistakes.
    for (const moves of [1, 2, 3])
      expect(at(cp(-900), blackMates(moves)).classification).toBe('mistake');
    expect(at(cp(-900), blackMates(1)).loss).toBeGreaterThanOrEqual(0.1);
    // From an equal position the loss alone makes it a Blunder.
    expect(at(cp(0), blackMates(1)).classification).toBe('blunder');
  });

  it('is a Blunder rather than a Miss when the mover had a mate of their own', () => {
    const r = at({ kind: 'mate', moves: 2, winner: 'white' }, blackMates(1));
    expect(r.classification).toBe('blunder');
  });

  it('leaves longer mates to the usual labels', () => {
    // From a lost position a long mate is often search noise: every move may be mated.
    expect(at(cp(-900), blackMates(4)).classification).toBe('excellent');
    // From a good position the loss alone makes it a Blunder.
    expect(at(cp(300), blackMates(6)).classification).toBe('blunder');
  });

  it('does not blame a move when the mate was coming anyway', () => {
    // The best move was mated too, or the second best was, which a short search can miss first.
    expect(at(blackMates(4), blackMates(2)).classification).toBe('best');
    expect(at(cp(-900), blackMates(2), { second: blackMates(3) }).classification).toBe('excellent');
    // The engine's own choice.
    expect(at(cp(-900), blackMates(1), { best: 'd1d7' }).classification).toBe('best');
  });

  it('keeps opening theory as Book, losing nothing', () => {
    const r = at(cp(-900), blackMates(1), { isBook: true });
    expect(r.classification).toBe('book');
    expect(r.loss).toBe(0);
    expect(classifyMove({ ...r, isBook: true, forced: true }).classification).toBe('book');
  });

  it('counts as a large loss for the opponent’s next move', () => {
    // The opponent who then fails to punish it can be a Miss.
    const r = at(cp(-900), blackMates(1));
    expect(r.loss).toBeGreaterThanOrEqual(CONFIG.miss.minOpponentLoss);
  });
});

describe('average centipawn loss', () => {
  it('comes from the same losses as the labels', () => {
    const game = parsePgn(`[SetUp "1"]\n[FEN "${QUIET}"]\n\n3. Bb5 a6 4. Ba4 *`);
    const evals = [
      evaluation(QUIET, [cp(50), 'f1b5']),
      evaluation(game.moves[0]!.fenAfter, [cp(-30), 'a7a6']),
      evaluation(game.moves[1]!.fenAfter, [cp(-30), 'b5a4']),
      evaluation(game.moves[2]!.fenAfter, [cp(-130), 'g8f6']),
    ];
    const { moves, stats } = reviewGame(game, evals, {});
    // Bb5 is the engine's own move: it loses nothing, even if the next search says otherwise.
    expect(moves[0]!.classification).toBe('best');
    expect(stats.white.acpl).toBe(0);
    // Black plays another move than the engine's, and gives White a pawn.
    const worse = evals.map((e, i) => (i === 1 ? evaluation(e.fen, [cp(-130), 'g8f6']) : e));
    expect(reviewGame(game, worse, {}).stats.black.acpl).toBe(100);
  });
});

describe('brilliant', () => {
  const mate = (moves: number): Score => ({ kind: 'mate', moves, winner: 'white' });

  it('finds Morphy’s queen sacrifice in the Opera Game', () => {
    const fen = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
    const r = play(
      fen,
      'Qb8+',
      [
        [mate(2), 'b3b8 d7b8 d1d8'],
        [cp(-20), 'b3e6'],
      ],
      [mate(1), 'd7b8 d1d8'],
    );
    expect(r.classification).toBe('brilliant');
  });

  it('finds Legal’s mate, where the queen is left hanging by a knight move', () => {
    const fen = 'r2qkbnr/ppp2p1p/2np2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 6';
    const r = play(
      fen,
      'Nxe5',
      [
        [cp(250), 'f3e5'],
        [cp(40), 'h2h3'],
      ],
      [cp(250), 'd6e5 d1g4'],
    );
    expect(sacrificeOf(r.move)).toMatchObject({ piece: 'q' });
    expect(r.classification).toBe('brilliant');
  });

  it('finds Byrne–Fischer 17...Be6, leaving the queen en prise', () => {
    const fen = 'r3r1k1/pp3pbp/1qp3p1/2B5/2BP2b1/Q1n2N2/P4PPP/3R1K1R b - - 3 17';
    const r = play(
      fen,
      'Be6',
      [
        [cp(-300), 'g4e6'],
        [cp(150), 'b6b5'],
      ],
      [cp(-300), 'c5b6 e6c4'],
    );
    expect(sacrificeOf(r.move)).toMatchObject({ piece: 'q' });
    expect(r.classification).toBe('brilliant');
  });

  it('ignores even trades, recaptures, winning positions and bad sacrifices', () => {
    const trade = 'r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    expect(
      play(
        trade,
        'Bxc6',
        [
          [cp(30), 'b5c6'],
          [cp(25), 'e1g1'],
        ],
        [cp(30), 'd7c6'],
      ).classification,
    ).toBe('best');
    const opera = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
    expect(
      play(
        opera,
        'Qb8+',
        [
          [mate(2), 'b3b8'],
          [cp(900), 'b3e6'],
        ],
        [mate(1), 'd7b8'],
      ).classification,
    ).toBe('best');
    expect(
      play(
        opera,
        'Qb8+',
        [
          [cp(0), 'b3e6'],
          [cp(-20), 'b3b7'],
        ],
        [cp(-900), 'd7b8'],
      ).classification,
    ).toBe('blunder');
    expect(
      play(
        opera,
        'Qxe6+',
        [
          [cp(300), 'b3e6'],
          [cp(0), 'b3b7'],
        ],
        [cp(300), 'f7e6'],
        {
          previousCaptureOn: 'e6',
        },
      ).classification,
    ).toBe('best');
  });
});

describe('reviewGame', () => {
  const game = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bf1 *');
  const fens = [game.initialFen, ...game.moves.map((m) => m.fenAfter)];
  const evals = fens.map((fen) => evaluation(fen, [cp(30), 'a2a4'], [cp(20), 'b2b4']));

  it('labels book moves and names the opening', () => {
    const review = reviewGame(game, evals, book as unknown as OpeningBook);
    expect(review.opening).toEqual({ eco: 'C70', name: 'Ruy Lopez: Morphy Defense' });
    expect(review.moves.map((m) => m.classification)).toEqual([
      ...Array<string>(6).fill('book'),
      'best',
    ]);
    expect(review.stats.white.counts.book).toBe(3);
    expect(review.stats.white.accuracy).toBeCloseTo(100);
  });
  it('builds the game accuracy from the same engine scores as the labels', () => {
    // Black's 2... Nc6 drops a rook according to the engine.
    const worse = evals.map((e, i) => (i >= 4 ? evaluation(e.fen, [cp(500), 'a2a4']) : e));
    const { moves, stats } = reviewGame(game, worse, {});
    const blunder = moves[3]!;
    expect(blunder.classification).toBe('blunder');
    expect(blunder.loss).toBe(moveLoss(game.moves[3]!, worse[3]!, worse[4]!));
    const losses = moves.flatMap((m, i) => (i % 2 ? [m.loss] : []));
    expect(stats.black.accuracy).toBe(gameAccuracy(losses));
    expect(stats.white.accuracy).toBeCloseTo(100);
  });
  it('leaves moves without a choice out of the accuracy and the totals', () => {
    // Black has only Kxg2, then White has many moves.
    const forced = parsePgn(
      '[SetUp "1"]\n[FEN "8/8/8/8/8/8/K5Q1/7k b - - 0 1"]\n\n1... Kxg2 2. Ka3 *',
    );
    const scores = [
      evaluation(forced.initialFen, [cp(0), 'h1g2']),
      evaluation(forced.moves[0]!.fenAfter, [cp(0), 'a2a3']),
      evaluation(forced.moves[1]!.fenAfter, [cp(0), 'g2g3']),
    ];
    const { stats, moves } = reviewGame(forced, scores, {});
    expect(moves[0]).toMatchObject({ classification: 'forced', loss: 0 });
    expect(moves[1]!.classification).toBe('best');
    expect(stats.black.moves).toBe(1);
    expect(Object.values(stats.black.counts).every((count) => count === 0)).toBe(true);
    expect(stats.white.counts.best).toBe(1);
  });
  it('reviews the part of a game that is evaluated so far', () => {
    const none = reviewStart(game, [], {});
    expect(none).toMatchObject({ moves: [], evals: [], opening: null });
    const { counts, ...totals } = none.stats.white;
    expect(totals).toEqual({ moves: 0, acpl: 0, accuracy: 100, winChance: 50 });
    expect(Object.values(counts).every((count) => count === 0)).toBe(true);
    expect(none.stats.black).toEqual(none.stats.white);

    const half = reviewStart(game, evals.slice(0, 4), {});
    expect(half.moves).toEqual(reviewGame(game, evals, {}).moves.slice(0, 3));
    expect([half.stats.white.moves, half.stats.black.moves]).toEqual([2, 1]);
  });
  it('rejects a mismatched number of evaluations', () => {
    expect(() => reviewGame(game, evals.slice(1), {})).toThrow(/evaluations/);
  });
  it('keys positions without move counters', () => {
    expect(positionKey(game.initialFen)).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
    );
  });
});
