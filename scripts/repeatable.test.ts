import { describe, expect, it } from 'vitest';
import { EnginePool, evaluateGame, parsePgn, type RunTask } from '../packages/core/src';
import { nodeTransport } from './engine';

describe('analysis with the real engine', () => {
  it('gives the same result every time, with any number of engines', async () => {
    const game = parsePgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nd4 5. Qd1 Qg5 6. Nf3 Qxg2 *');
    const analyse = async (engines: number, order: 'queue' | 'reverse') => {
      const pool = new EnginePool(nodeTransport, engines);
      const waiting: (() => void)[] = [];
      // The second way also turns the order of the positions around.
      const run: RunTask =
        order === 'queue'
          ? (task, signal) => pool.run(task, signal)
          : async (task, signal) => {
              await new Promise<void>((resolve) => {
                if (waiting.push(resolve) === 1)
                  setTimeout(() => waiting.reverse().forEach((start) => start()));
              });
              return pool.run(task, signal);
            };
      const evals = await evaluateGame(game, run, { nodes: 4_000, bookPlies: 2 });
      pool.terminate();
      return evals;
    };
    const first = await analyse(1, 'queue');
    // Some positions need more than one search.
    expect(first.some((e) => e.lines.length > 1)).toBe(true);
    expect(await analyse(3, 'queue')).toEqual(first);
    expect(await analyse(2, 'reverse')).toEqual(first);
  }, 60_000);
});
