/**
 * Times the analysis as it was before (see scripts/before.ts) and as it is now, taking turns on the
 * same games so that a warm laptop slows both down equally. Run it on an otherwise idle machine.
 * Usage: npx tsx scripts/timing.ts [games]
 */
import { EnginePool, evaluateGame } from '../packages/core/src';
import { BUDGETS } from './analyse';
import { mean, referenceGames } from './calibration';
import { nodeTransport } from './engine';

const path = './.cache/before/packages/core/src/index.ts';
// The old code is not part of this project, so it has no types here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const old = (await import(path)) as any;
const ENGINES = 6;
const oldPool = new old.EnginePool(nodeTransport, ENGINES);
const newPool = new EnginePool(nodeTransport, ENGINES);
await Promise.all([oldPool.warmUp(), newPool.warmUp()]);
const games = (await referenceGames()).slice(0, Number(process.argv[2] ?? 8));

const seconds = async (run: () => Promise<unknown>) => {
  const start = performance.now();
  await run();
  return (performance.now() - start) / 1000;
};
for (const [name, nodes] of [
  ['fast', BUDGETS.fast],
  ['deep', BUDGETS.deep],
] as const) {
  const times: [number, number][] = [];
  for (const { parsed, bookPlies } of games)
    times.push([
      await seconds(() =>
        old.evaluateGame(
          parsed,
          (request: unknown, signal: unknown) => oldPool.search(request, signal),
          { nodes, bookPlies, parallel: ENGINES },
        ),
      ),
      await seconds(() =>
        evaluateGame(parsed, (task, signal) => newPool.run(task, signal), { nodes, bookPlies }),
      ),
    ]);
  const [before, now] = [mean(times.map((t) => t[0])), mean(times.map((t) => t[1]))];
  console.log(
    `${name}: ${before.toFixed(1)} s per game before, ${now.toFixed(1)} s now (${(now / before).toFixed(2)}x)`,
  );
}
process.exit(0);
