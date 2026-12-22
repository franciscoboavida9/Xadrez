import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  EnginePool,
  nodesFor,
  searchKey,
  STRENGTHS,
  UciEngine,
  evaluateGame,
  parseLine,
  parsePgn,
  terminalEval,
  type EngineLine,
  type PositionEval,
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
    expect(parseLine(info, 'black')).toEqual({
      line: { score: { kind: 'cp', cp: -40 }, pv: ['e7e5', 'g1f3'], depth: 12 },
      bound: false,
    });
    expect(parseLine('info depth 9 score mate -3 pv a1a2', 'white')!.line.score).toEqual({
      kind: 'mate',
      moves: 3,
      winner: 'black',
    });
    expect(parseLine('info depth 9 score cp 12 lowerbound pv a1a2', 'white')!.bound).toBe(true);
    expect(parseLine('info string hello', 'white')).toBeNull();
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

  it('sees draws by repetition only with the moves that led there', () => {
    const chess = new Chess();
    for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) chess.move(move);
    expect(terminalEval(chess)!.score).toEqual({ kind: 'cp', cp: 0 });
    expect(terminalEval(chess.fen())).toBeNull();
    expect(terminalEval('4k3/8/8/8/8/8/8/R3K3 w - - 100 80')!.score).toEqual({ kind: 'cp', cp: 0 });
  });
});

/** An engine that answers with the given lines after `go`, or never if there are none. */
function scripted(lines: string[], sent: string[] = []): UciTransport {
  let emit: (line: string) => void = () => {};
  return {
    send(line) {
      sent.push(line);
      queueMicrotask(() => {
        if (line === 'uci') emit('uciok');
        if (line === 'isready') emit('readyok');
        if (line.startsWith('go')) lines.forEach((reply) => emit(reply));
      });
    },
    onLine: (listener) => void (emit = listener),
    onError: () => {},
    terminate: () => {},
  };
}

describe('UciEngine', () => {
  it('sends the moves that led to the position', async () => {
    const sent: string[] = [];
    const engine = new UciEngine(
      scripted(['info depth 1 score cp 5 pv e7e5', 'bestmove e7e5'], sent),
    );
    await engine.search({ fen: BLACK, history: { start: START, moves: ['e2e4'] }, nodes: 1 });
    expect(sent).toContain(`position fen ${START} moves e2e4`);
    await engine.search({ fen: START, history: { start: START, moves: [] }, nodes: 1 });
    expect(sent).toContain(`position fen ${START}`);
  });

  it('takes the move in bestmove as the engine’s choice', async () => {
    const engine = new UciEngine(
      scripted([
        'info depth 9 score cp 10 pv c7c5',
        'info depth 10 score cp 30 lowerbound pv e7e5 g1f3',
        'bestmove e7e5',
      ]),
    );
    const [best] = await engine.search({ fen: BLACK, nodes: 1 });
    expect(best.pv[0]).toBe('e7e5');
    expect(best.score).toEqual({ kind: 'cp', cp: -30 });
  });

  it('lists each move once when a later depth reorders the lines', async () => {
    const engine = new UciEngine(
      scripted([
        'info depth 13 multipv 1 score cp 38 pv f1b5',
        'info depth 13 multipv 2 score cp 35 pv d2d4',
        'info depth 13 multipv 3 score cp 30 pv f1c4',
        'info depth 14 multipv 1 score cp 42 pv f1b5',
        'info depth 14 multipv 2 score cp 30 pv f1c4',
        'info depth 14 multipv 3 score cp 19 upperbound pv d2d4',
        'bestmove f1b5',
      ]),
    );
    const lines = await engine.search({ fen: START, nodes: 1, multiPv: 3 });
    expect(lines.map((line) => line.pv[0])).toEqual(['f1b5', 'f1c4', 'd2d4']);
  });

  it('keeps the exact score of a move over a later bound for the same move', async () => {
    const engine = new UciEngine(
      scripted([
        'info depth 13 multipv 1 score cp 40 pv e2e4',
        'info depth 13 multipv 2 score cp 30 pv d2d4',
        'info depth 14 multipv 1 score cp 42 pv e2e4',
        'info depth 14 multipv 2 score cp -200 upperbound pv d2d4',
        'bestmove e2e4',
      ]),
    );
    const lines = await engine.search({ fen: START, nodes: 1, multiPv: 2 });
    expect(lines.map((line) => line.score)).toEqual([
      { kind: 'cp', cp: 42 },
      { kind: 'cp', cp: 30 },
    ]);
  });

  it('keeps a line that only ever had a bound, in its place', async () => {
    const engine = new UciEngine(
      scripted([
        'info depth 9 multipv 1 score cp 40 pv e2e4',
        'info depth 9 multipv 2 score cp 25 lowerbound pv d2d4',
        'info depth 9 multipv 3 score cp 20 pv g1f3',
        'bestmove e2e4',
      ]),
    );
    const lines = await engine.search({ fen: START, nodes: 1, multiPv: 3 });
    expect(lines.map((line) => line.pv[0])).toEqual(['e2e4', 'd2d4', 'g1f3']);
  });

  it('gives up on an engine that stops answering', async () => {
    const engine = new UciEngine(scripted([]), { timeoutMs: 50 });
    await expect(engine.search({ fen: START, nodes: 1 })).rejects.toThrow('stopped responding');
    expect(engine.failed).toBe(true);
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

describe('EnginePool when an engine crashes', () => {
  it('replaces the engine and keeps going with the next task', async () => {
    const live = new Set<number>();
    let created = 0;
    const engines = new EnginePool(() => {
      const transport = fakeEngine(live);
      // The first engine dies as soon as it is asked to search.
      if (++created === 1) {
        let fail: (error: Error) => void = () => {};
        return {
          ...transport,
          send: (line) =>
            line.startsWith('go')
              ? queueMicrotask(() => fail(new Error('crashed')))
              : transport.send(line),
          onError: (listener) => void (fail = listener),
        };
      }
      return transport;
    }, 1);
    await expect(engines.run((search) => search({ fen: START, nodes: 1 }))).rejects.toThrow(
      'crashed',
    );
    const [line] = await engines.run((search) => search({ fen: START, nodes: 1 }));
    expect(line.pv[0]).toBe('e7e5');
    expect(created).toBe(2);
    expect(live.size).toBe(1);
    engines.terminate();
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
    expect(searches[3]!.history).toEqual({
      start: game.initialFen,
      moves: ['e2e4', 'e7e5', 'g1f3'],
    });
  });

  it('scores a final repetition as a draw without searching it', async () => {
    const game = parsePgn('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2');
    const searched: string[] = [];
    const run: RunTask = (task) =>
      task(async (request) => {
        searched.push(request.fen);
        return [line(50, 'e2e4')];
      });
    const evals = await evaluateGame(game, run, { nodes: 10, bookPlies: 0 });
    expect(searched).toHaveLength(8);
    expect(evals.at(-1)!.lines[0].score).toEqual({ kind: 'cp', cp: 0 });
    // The same position earlier in the game is searched as usual.
    expect(evals[4]!.lines[0].score).toEqual({ kind: 'cp', cp: 50 });
  });

  it('searches only the positions that are not known yet', async () => {
    const game = parsePgn('1. e4 e5 2. Nf3 *');
    const searched: string[] = [];
    const run: RunTask = (task) =>
      task(async (request) => {
        searched.push(request.fen);
        return [line(0, 'a2a3')];
      });
    const known: PositionEval[] = [];
    known[1] = { fen: 'kept', lines: [line(7, 'e7e5')] };
    const progress: number[] = [];
    const reported: number[] = [];
    const evals = await evaluateGame(game, run, {
      nodes: 10,
      bookPlies: 0,
      known,
      onEval: (index) => reported.push(index),
      onProgress: (share) => progress.push(share),
    });
    expect(reported.sort()).toEqual([0, 2, 3]);
    expect(searched).toHaveLength(3);
    expect(searched).not.toContain(game.moves[0]!.fenAfter);
    expect(evals[1]!.fen).toBe('kept');
    expect(progress[0]).toBe(1 / 4);
    expect(progress.at(-1)).toBe(1);
  });

  it('cancels the rest of the game when one position fails', async () => {
    const game = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
    const engines = new EnginePool(() => fakeEngine(new Set()), 1);
    let tasks = 0;
    const run: RunTask = (task, signal) =>
      engines.run(async (search) => {
        if (++tasks === 2) throw new Error('broken');
        return task(search);
      }, signal);
    await expect(evaluateGame(game, run, { nodes: 10, bookPlies: 0 })).rejects.toThrow('broken');
    await new Promise((resolve) => setTimeout(resolve, 10));
    // The engine may pick up the next task before the failure is known; the other four never run.
    expect(tasks).toBeLessThanOrEqual(3);
    engines.terminate();
  });
});

describe('search settings', () => {
  it('give each strength its budget, and less on phones', () => {
    expect(nodesFor('fast')).toBe(150_000);
    expect(nodesFor('deep')).toBe(500_000);
    expect(nodesFor('fast', true)).toBe(75_000);
    expect(STRENGTHS).toEqual(['fast', 'deep']);
  });

  it('name everything that changes the result in the key', () => {
    expect(searchKey('sf', 150_000)).not.toBe(searchKey('sf', 75_000));
    expect(searchKey('sf', 150_000)).not.toBe(searchKey('other', 150_000));
    expect(searchKey('sf', 150_000)).toBe(searchKey('sf', 150_000));
  });
});
