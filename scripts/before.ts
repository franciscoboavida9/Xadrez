/**
 * Runs the analysis as it was before these changes (commit 22b8aab) on the reference games, to have
 * something to compare with. Needs that commit next to the cache:
 *   git worktree add --detach scripts/.cache/before 22b8aab
 * Usage: npx tsx scripts/before.ts
 */
import { nodesFor } from '../packages/core/src';
import { appendLine, book, readLines, referenceGames } from './calibration';
import { nodeTransport } from './engine';

export const BEFORE_FILE = 'before.jsonl';
export interface BeforeRun {
  run: 'fast' | 'fast again' | 'deep' | 'phone';
  uuid: string;
  seconds: number;
  classes: string[];
  losses: number[];
  /** White's evaluation of every position: centipawns, or mate as +-10000. */
  cps: number[];
  accuracy: { white: number; black: number };
}

if (process.argv[1]?.endsWith('before.ts')) {
  const path = './.cache/before/packages/core/src/index.ts';
  // The old code is not part of this project, so it has no types here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const old = (await import(path)) as any;
  const pool = new old.EnginePool(nodeTransport, 6);
  await pool.warmUp();
  const games = await referenceGames();
  const done = new Set(readLines<BeforeRun>(BEFORE_FILE).map((r) => `${r.run} ${r.uuid}`));
  const runs = [
    ['fast', nodesFor('fast')],
    ['fast again', nodesFor('fast')],
    ['deep', nodesFor('deep')],
    ['phone', nodesFor('fast', true)],
  ] as const;
  for (const [run, nodes] of runs)
    for (const { uuid, parsed, bookPlies } of games) {
      if (done.has(`${run} ${uuid}`)) continue;
      const started = performance.now();
      const evals = await old.evaluateGame(
        parsed,
        (request: unknown, signal: unknown) => pool.search(request, signal),
        { nodes, bookPlies, parallel: 6 },
      );
      const seconds = (performance.now() - started) / 1000;
      const review = old.reviewGame(parsed, evals, book);
      appendLine(BEFORE_FILE, {
        run,
        uuid,
        seconds,
        classes: review.moves.map((m: { classification: string }) => m.classification),
        losses: review.moves.map((m: { loss: number }) => m.loss),
        cps: evals.map(({ lines: [{ score }] }: { lines: [{ score: never }] }) => cpOf(score)),
        accuracy: { white: review.stats.white.accuracy, black: review.stats.black.accuracy },
      } satisfies BeforeRun);
    }
  process.exit(0);
}

export function cpOf(score: { kind: string; cp?: number; winner?: string }): number {
  return score.kind === 'cp' ? score.cp! : score.winner === 'white' ? 10_000 : -10_000;
}
