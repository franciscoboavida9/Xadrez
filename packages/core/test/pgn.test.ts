import { describe, expect, it } from 'vitest';
import { clockAt, lineMoves, parsePgn, PgnError, timeClassOf } from '../src';

// Layout of a real chess.com export, with the player names replaced.
const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.02"]
[Round "-"]
[White "player_one"]
[Black "player_two"]
[Result "1-0"]
[CurrentPosition "r1bqkbnr/ppp2Qpp/2np4/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4"]
[Timezone "UTC"]
[ECO "C20"]
[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Opening"]
[UTCDate "2026.11.02"]
[UTCTime "20:15:01"]
[WhiteElo "971"]
[BlackElo "988"]
[TimeControl "180+2"]
[Termination "player_one won by checkmate"]
[Link "https://www.chess.com/game/live/1"]

1. e4 {[%clk 0:03:01.9]} 1... e5 {[%clk 0:03:00.5]} 2. Bc4 {[%clk 0:03:01]} 2... Nc6 {[%clk 0:02:55]} 3. Qh5 {[%clk 0:03:00]} 3... d6 {[%clk 0:02:50.1]} 4. Qxf7# {[%clk 0:02:58]} 1-0
`;

describe('parsePgn', () => {
  it('reads a chess.com game with clocks', () => {
    const game = parsePgn(CHESSCOM);
    expect(game.white).toEqual({ name: 'player_one', rating: 971 });
    expect(game.result).toBe('1-0');
    expect(game.timeClass).toBe('blitz');
    expect(game.date).toBe('2026-11-02');
    expect(game.moves).toHaveLength(7);
    expect(game.moves[0]).toMatchObject({ ply: 1, color: 'white', san: 'e4', uci: 'e2e4' });
    expect(game.moves[0]!.clock).toBeCloseTo(181.9);
    expect(game.moves[0]!.timeSpent).toBeCloseTo(0.1);
    expect(game.moves[3]).toMatchObject({ clock: 175, timeSpent: 7.5 });
    expect(game.moves[6]).toMatchObject({ san: 'Qxf7#', captured: 'p', piece: 'q' });
    expect(game.moves[1]!.fenBefore).toBe(game.moves[0]!.fenAfter);
  });

  it('knows both clocks at every point of the game', () => {
    const game = parsePgn(CHESSCOM);
    expect([clockAt(game, 0, 'white'), clockAt(game, 0, 'black')]).toEqual([180, 180]);
    expect([clockAt(game, 1, 'white'), clockAt(game, 1, 'black')]).toEqual([181.9, 180]);
    expect([clockAt(game, 6, 'white'), clockAt(game, 6, 'black')]).toEqual([180, 170.1]);
    expect(clockAt(parsePgn('[TimeControl "300"]\n\n1. e4 *'), 1, 'white')).toBeNull();
  });

  it('reads a bare move list', () => {
    const game = parsePgn('1. e4 e5 2. Nf3');
    expect(game.white).toEqual({ name: 'Unknown', rating: null });
    expect(game.timeClass).toBe('unknown');
    expect(game.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('starts from a custom position', () => {
    const game = parsePgn('[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n\n1. a8=Q+ *');
    expect(game.moves[0]).toMatchObject({ uci: 'a7a8q', promotion: 'q' });
  });

  it('rejects junk, empty games and variants', () => {
    expect(() => parsePgn('1. e4 Zz9')).toThrow(PgnError);
    expect(() => parsePgn('')).toThrow(PgnError);
    expect(() => parsePgn('[Variant "Chess960"]\n\n1. e4 *')).toThrow(/standard/);
  });

  it('derives the time class', () => {
    expect(timeClassOf('60')).toBe('bullet');
    expect(timeClassOf('180+2')).toBe('blitz');
    expect(timeClassOf('600')).toBe('rapid');
    expect(timeClassOf('1/86400')).toBe('daily');
    expect(timeClassOf('40/7200:3600')).toBe('unknown');
  });

  it('reads the clock of a daily game as a tenth of the time spent, as chess.com writes it', () => {
    const { moves } = parsePgn(
      '[TimeControl "1/86400"]\n\n1. e4 {[%clk 0:09:58]} e5 {[%clk 2:00:00]} 2. d4 {[%clk 1:00:00]} *',
    );
    expect(moves.map((move) => move.timeSpent)).toEqual([5980, 72000, 36000]);
    expect(moves.map((move) => move.clock)).toEqual([null, null, null]);
  });

  it('reads two comments in a row, as in an analysed game from lichess', () => {
    const { moves } = parsePgn('1. e4 { [%eval 0.2] [%clk 0:03:00] } { Good. } e5 *');
    expect(moves.map((move) => move.clock)).toEqual([180, null]);
  });
});

describe('lineMoves', () => {
  it('describes the moves of an engine line like those of a game', () => {
    const game = parsePgn(CHESSCOM);
    const uci = game.moves.map((move) => move.uci);
    const untimed = game.moves.map((move) => ({ ...move, clock: null, timeSpent: null }));
    expect(lineMoves(game.initialFen, uci, 1)).toEqual(untimed);
    expect(lineMoves(game.moves[2]!.fenAfter, uci.slice(3), 4)).toEqual(untimed.slice(3));
  });

  it('stops at the first move that is not legal, also a promotion without a piece', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 60';
    expect(lineMoves(fen, ['a7a8n', 'h7h6', 'h6h7'], 119).map((move) => move.san)).toEqual([
      'a8=N',
      'Kh6',
    ]);
    expect(lineMoves(fen, ['a7a8'], 119)).toEqual([]);
  });
});
