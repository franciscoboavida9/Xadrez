import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineLine, MaiaResult, Task } from '@chess-review/core';
import { store, type GameRecord } from '../storage';

// The engine and the rating model run in workers, which tests do not have. These stand-ins count
// what is asked of them.
// `searches` leaves out the first look.
const engine = vi.hoisted(() => ({
  searches: 0,
  quick: 0,
  fail: false,
  onSearch: () => {},
  /** The first look answers after the real searches. */
  quickLater: false,
  /** Tasks at the same time, now and at most. */
  busy: 0,
  most: 0,
}));
const maia = vi.hoisted(() => ({ runs: 0, fail: false, before: async () => {} }));

vi.mock('../engine/stockfish', () => ({
  deviceNodes: () => 1_000,
  QUICK_NODES: 10,
  engine: {
    warmUp: async () => {},
    run: async <T>(task: Task<T>, signal?: AbortSignal) => {
      engine.most = Math.max(engine.most, ++engine.busy);
      const result = task(async ({ nodes }) => {
        signal?.throwIfAborted();
        if (nodes < 100) {
          engine.quick++;
          if (engine.quickLater) await new Promise((resolve) => setTimeout(resolve, 30));
          return { score: { kind: 'cp', cp: 999 }, pv: ['a2a3'], depth: 1 } satisfies EngineLine;
        }
        engine.searches++;
        engine.onSearch();
        if (engine.fail) throw new Error('engine broke');
        return { score: { kind: 'cp', cp: 20 }, pv: ['a2a3'], depth: 1 } satisfies EngineLine;
      });
      return result.finally(() => engine.busy--);
    },
  },
}));
vi.mock('../elo/maia', () => ({
  runMaia: async (): Promise<MaiaResult> => {
    maia.runs++;
    await maia.before();
    if (maia.fail) throw new Error('model missing');
    return {
      curves: { white: [-2, -1.5, -1.8], black: [-2, -1.6, -1.9] },
      moves: { white: 2, black: 2 },
    };
  },
}));

const { analyseGame, analysisKey } = await import('./analyse');

let count = 0;
async function newGame(headers = ''): Promise<string> {
  const id = `game-${count++}`;
  const record: GameRecord = {
    id,
    source: 'pgn',
    url: null,
    pgn: `${headers}1. a3 h6 2. b3 g6 *`,
    playedAt: 1,
    white: { name: 'a', rating: null },
    black: { name: 'b', rating: null },
    result: '*',
    ending: null,
    timeClass: 'blitz',
    timeControl: null,
    rated: false,
    chesscomAccuracy: null,
    opening: null,
    updatedAt: 1,
  };
  await store.addGames([record]);
  return id;
}
const analyse = (id: string, signal = new AbortController().signal) =>
  analyseGame(id, 'fast', signal, () => {});

beforeEach(() => {
  engine.searches = 0;
  engine.quick = 0;
  engine.fail = false;
  engine.onSearch = () => {};
  maia.runs = 0;
  maia.fail = false;
  maia.before = async () => {};
});

describe('analyseGame', () => {
  it('runs the engine and the rating model once, and saves both', async () => {
    const id = await newGame();
    await analyse(id);
    expect(engine.searches).toBeGreaterThanOrEqual(5);
    expect(maia.runs).toBe(1);
    expect((await store.getAnalysis(analysisKey(id, 'fast')))!.evals).toHaveLength(5);
    expect(await store.getRating(id)).toBeDefined();

    // Everything is saved, so a second visit does nothing.
    engine.searches = 0;
    await analyse(id);
    expect(engine.searches).toBe(0);
    expect(maia.runs).toBe(1);
  });

  it('shows a first look at the whole game, and saves only the real results', async () => {
    const id = await newGame();
    const depths: string[] = [];
    await analyseGame(id, 'fast', new AbortController().signal, ({ evals }) =>
      depths.push(
        evals.map((e) => (e?.lines[0].score as { cp: number } | undefined)?.cp ?? '-').join(' '),
      ),
    );
    expect(engine.quick).toBeGreaterThanOrEqual(5);
    // Every position is there before the last real result, and real ones are never replaced.
    expect(depths.findIndex((d) => !d.includes('-'))).toBeLessThan(depths.length - 1);
    expect(depths.at(-1)).toBe('20 20 20 20 20');
    const { evals } = (await store.getAnalysis(analysisKey(id, 'fast')))!;
    expect(evals.map((e) => e.lines[0].score)).toEqual(Array(5).fill({ kind: 'cp', cp: 20 }));
  });

  it('keeps a real result when the first look comes later, and says 100 only when saved', async () => {
    const id = await newGame();
    engine.quickLater = true;
    const shown: { cps: (number | undefined)[]; percent: number }[] = [];
    await analyseGame(id, 'fast', new AbortController().signal, ({ evals, percent }) =>
      shown.push({
        cps: evals.map((e) => (e?.lines[0].score as { cp: number } | undefined)?.cp),
        percent,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    engine.quickLater = false;
    expect(shown.at(-1)!.cps).toEqual(Array(5).fill(20));
    expect(Math.max(...shown.map(({ percent }) => percent))).toBe(99);
  });

  it('uses only some engines in the background, and takes no first look', async () => {
    const id = await newGame();
    engine.most = 0;
    await analyseGame(id, 'fast', new AbortController().signal, () => {}, 2);
    expect(engine.most).toBe(2);
    expect(engine.quick).toBe(0);
    expect((await store.getAnalysis(analysisKey(id, 'fast')))!.evals).toHaveLength(5);
  });

  it('leaves the engines at once when a background analysis stops', async () => {
    const id = await newGame();
    const controller = new AbortController();
    engine.onSearch = () => controller.abort();
    await expect(analyseGame(id, 'fast', controller.signal, () => {}, 1)).rejects.toThrow();
    expect(engine.searches).toBe(1);
  });

  it('saves the review without waiting for the rating model', async () => {
    const id = await newGame();
    let release = () => {};
    maia.before = () => new Promise<void>((resolve) => (release = resolve));
    let done = false;
    const running = analyse(id).then(() => (done = true));
    // The engine's results are saved while the rating model is still busy.
    await vi.waitFor(async () =>
      expect(await store.getAnalysis(analysisKey(id, 'fast'))).toBeDefined(),
    );
    expect(await store.getRating(id)).toBeUndefined();
    expect(done).toBe(false);
    // The analysis resolves only once the rating is saved too.
    release();
    await running;
    expect(await store.getRating(id)).toBeDefined();
  });

  it('runs only the rating model when the engine’s results are saved', async () => {
    const id = await newGame();
    maia.fail = true;
    await analyse(id);
    // The analysis is saved without a rating, and the rating model is tried again next time.
    expect(await store.getAnalysis(analysisKey(id, 'fast'))).toBeDefined();
    expect(await store.getRating(id)).toBeUndefined();
    maia.fail = false;
    engine.searches = 0;
    await analyse(id);
    expect(engine.searches).toBe(0);
    expect(maia.runs).toBe(2);
    expect(await store.getRating(id)).toBeDefined();
  });

  it('runs only the engine when the rating is saved, as after switching strength', async () => {
    const id = await newGame();
    await store.putRating(id, {
      curves: { white: [-2, -1.5, -1.8], black: null },
      moves: { white: 2, black: 0 },
    });
    await analyse(id);
    expect(maia.runs).toBe(0);
    expect(await store.getAnalysis(analysisKey(id, 'fast'))).toBeDefined();
  });

  it('leaves the rating model out when a player has a rating', async () => {
    const id = await newGame('[WhiteElo "1200"]\n\n');
    await analyse(id);
    expect(maia.runs).toBe(0);
    expect(await store.getAnalysis(analysisKey(id, 'fast'))).toBeDefined();
  });

  it('saves no engine results when the engine fails', async () => {
    const broken = await newGame();
    engine.fail = true;
    await expect(analyse(broken)).rejects.toThrow('engine broke');
    expect(await store.getAnalysis(analysisKey(broken, 'fast'))).toBeUndefined();
  });

  it('carries on where it stopped when the game is left halfway, and keeps the rating', async () => {
    const id = await newGame();
    const controller = new AbortController();
    // The game is left during the third search, while the rating model is still busy. That search
    // finishes and is kept, as in the engine pool; the rating model finishes anyway.
    let release = () => {};
    maia.before = () => new Promise<void>((resolve) => (release = resolve));
    engine.onSearch = () => {
      if (engine.searches === 3) {
        controller.abort();
        release();
      }
    };
    await expect(analyse(id, controller.signal)).rejects.toThrow();
    expect(await store.getAnalysis(analysisKey(id, 'fast'))).toBeUndefined();
    await vi.waitFor(async () => expect(await store.getRating(id)).toBeDefined());
    const saved = (await store.getPartial(analysisKey(id, 'fast'))).filter(Boolean).length;
    expect(saved).toBe(3);

    // The next visit searches only the rest, and the finished analysis replaces the saved positions.
    engine.searches = 0;
    engine.onSearch = () => {};
    const shown: number[] = [];
    await analyseGame(id, 'fast', new AbortController().signal, ({ evals }) =>
      shown.push(evals.filter(Boolean).length),
    );
    expect(engine.searches).toBe(5 - saved);
    expect(shown[0]).toBe(saved);
    expect((await store.getAnalysis(analysisKey(id, 'fast')))!.evals).toHaveLength(5);
    expect(await store.getPartial(analysisKey(id, 'fast'))).toEqual([]);
  });
});
