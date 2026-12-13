import { describe, expect, it } from 'vitest';
import {
  EnginePool,
  evaluateGame,
  parseInfo,
  parsePgn,
  terminalEval,
  type EngineLine,
  type RunTask,
  type SearchRequest,
  type UciTransport,
} from '../src';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function fakeEngine(live: Set<number>, sent: string[] = []): UciTransport {
  const id = Math.random();
  live.add(id);
  let emit: (line: string) => void = () => {};
  return {
    send(line) {
      sent.push(line);
      queueMicrotask(() => {
        if (line === 'uci') emit('uciok');
        if (line === 'isready') emit('readyok');
        if (line.startsWith('go')) {
          emit('info depth 7 score cp 10 pv c7c5');
          emit('info depth 8 score cp 30 pv e7e5 g1f3');
          emit('bestmove e7e5');
        }
      });
    },
    onLine: (listener) => void (emit = listener),
    onError: () => {},
    terminate: () => void live.delete(id),
  };
}

describe('UCI parsing', () => {
  it('turns scores to White point of view', () => {
    const info = 'info depth 12 seldepth 15 score cp 40 nodes 1 pv e7e5 g1f3';
    expect(parseInfo(info, 'black')).toEqual({
      score: { kind: 'cp', cp: -40 },
      pv: ['e7e5', 'g1f3'],
      depth: 12,
    });
    expect(parseInfo('info depth 9 score mate -3 pv a1a2', 'white')!.score).toEqual({
      kind: 'mate',
      moves: 3,
      winner: 'black',
    });
    expect(parseInfo('info depth 9 score cp 12 lowerbound pv a1a2', 'white')).toBeNull();
    expect(parseInfo('info string hello', 'white')).toBeNull();
  });

  it('scores finished games without the engine', () => {
    const mated = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(terminalEval(mated)!.score).toEqual({
      kind: 'mate',
      moves: 0,
      winner: 'black',
    });
    expect(terminalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')!.score).toEqual({
      kind: 'cp',
      cp: 0,
    });
    expect(terminalEval(START)).toBeNull();
  });
});

describe('EnginePool', () => {
  const pool = (size: number, live = new Set<number>(), sent: string[] = []) =>
    new EnginePool(() => fakeEngine(live, sent), size);

  it('spreads tasks over engines that stay loaded', async () => {
    const live = new Set<number>();
    const sent: string[] = [];
    const engines = pool(3, live, sent);
    await engines.warmUp();
    expect(live.size).toBe(3);
    const results = await Promise.all(
      [START, BLACK, START, BLACK].map((fen) =>
        engines.run((search) => search({ fen, nodes: 100 })),
      ),
    );
    expect(results.map(([line]) => line.score)).toEqual(
      [30, -30, 30, -30].map((cp) => ({ kind: 'cp', cp })),
    );
    await engines.run((search) => search({ fen: START, nodes: 50, moves: ['a2a3', 'a2a4'] }));
    expect(sent.at(-1)).toBe('go nodes 50 searchmoves a2a3 a2a4');
    expect(live.size).toBe(3);
    engines.terminate();
    expect(live.size).toBe(0);
  });

  it('clears the engine before every task, not between the searches of one', async () => {
    const sent: string[] = [];
    const engines = pool(1, new Set(), sent);
    await engines.run(async (search) => {
      await search({ fen: START, nodes: 1 });
      await search({ fen: START, nodes: 2, multiPv: 2 });
    });
    await engines.run((search) => search({ fen: START, nodes: 3 }));
    expect(sent.filter((line) => /^(ucinewgame|go|setoption name Multi)/.test(line))).toEqual([
      'ucinewgame',
      'go nodes 1',
      'setoption name MultiPV value 2',
      'go nodes 2',
      'ucinewgame',
      'setoption name MultiPV value 1',
      'go nodes 3',
    ]);
  });

  it('drops cancelled tasks and keeps its engines', async () => {
    const sent: string[] = [];
    const live = new Set<number>();
    const engines = pool(1, live, sent);
    const controller = new AbortController();
    const first = engines.run(async (search) => {
      await search({ fen: START, nodes: 1 });
      controller.abort();
    });
    const cancelled = engines.run((search) => search({ fen: START, nodes: 2 }), controller.signal);
    const later = engines.run((search) => search({ fen: START, nodes: 3 }));
    await expect(cancelled).rejects.toThrow();
    await Promise.all([first, later]);
    expect(sent.filter((line) => line.startsWith('go'))).toEqual(['go nodes 1', 'go nodes 3']);

    const between = new AbortController();
    const halfway = engines.run(async (search) => {
      await search({ fen: START, nodes: 4 });
      between.abort();
      await search({ fen: START, nodes: 5 });
    }, between.signal);
    await expect(halfway).rejects.toThrow();
    await engines.run((search) => search({ fen: START, nodes: 6 }));
    expect(sent.at(-1)).toBe('go nodes 6');
    expect(live.size).toBe(1);
  });
});

describe('evaluateGame', () => {
  const line = (cp: number, move: string): EngineLine => ({
    score: { kind: 'cp', cp },
    pv: [move],
    depth: 10,
  });

  it('searches every position, and the second-best move where the label needs it', async () => {
    // 2. Nf3 is the engine's choice here, 2... Nc6 is not.
    const game = parsePgn('1. e4 e5 2. Nf3 Nc6 *');
    const searches: SearchRequest[] = [];
    const run: RunTask = (task) =>
      task(async (request) => {
        searches.push(request);
        return request.moves ? [line(-900, 'a2a3')] : [line(0, 'g1f3')];
      });
    const evals = await evaluateGame(game, run, { nodes: 100_000, bookPlies: 2 });
    expect(searches.filter((s) => !s.moves).map((s) => s.nodes)).toEqual([
      5_000, 5_000, 100_000, 100_000, 100_000,
    ]);
    expect(evals.map((e) => e.lines.length)).toEqual([1, 1, 2, 1, 1]);
    const second = searches.filter((s) => s.moves);
    expect(second.map((s) => s.nodes)).toEqual([15_000, 100_000]);
    expect(second[0]!.moves).not.toContain('g1f3');
  });
});
