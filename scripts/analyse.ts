/**
 * Analyses the sample games the way the app does (same code, engine and budget) and keeps every
 * position's evaluation in scripts/.cache, so nothing that is fitted later needs the engine again.
 * Can be stopped and resumed.
 *
 *   npx tsx scripts/analyse.ts fast          all 600 games
 *   npx tsx scripts/analyse.ts deep 60       the first 60, to compare budgets (also: phone)
 *   npx tsx scripts/analyse.ts maia          the rating model, which does not need the engine
 */
import { InferenceSession, Tensor } from 'onnxruntime-node';
import {
  EnginePool,
  evaluateGame,
  MAIA_MODEL_FILE,
  maiaCurves,
  nodesFor,
  searchKey,
  STOCKFISH_BUILD,
  type MaiaResult,
  type PositionEval,
} from '../packages/core/src';
import { appendLine, oldAnalyses, readLines, sampleGames } from './calibration';
import { nodeTransport } from './engine';

/** The app's budgets; "phone" is Fast on a phone. */
export const BUDGETS = {
  fast: nodesFor('fast'),
  deep: nodesFor('deep'),
  phone: nodesFor('fast', true),
} as const;
export type Budget = keyof typeof BUDGETS;

export const EVALS_FILE = 'evals.jsonl';
export interface SavedEvals {
  uuid: string;
  budget: Budget;
  /** The search they come from, as the app keys it. Older lines have none. */
  search?: string;
  seconds: number;
  evals: PositionEval[];
}
/** The search a budget stands for, as the app would key its saved analyses. */
const searchFor = (budget: Budget) => searchKey(STOCKFISH_BUILD, BUDGETS[budget]);

/**
 * Saved evaluations for one budget, by game; the latest line wins. Says so when some come from
 * other search settings or code, which `analyse.ts` then does again.
 */
export function savedEvals(budget: Budget): Map<string, SavedEvals> {
  const all = readLines<SavedEvals>(EVALS_FILE).filter((e) => e.budget === budget);
  const byGame = new Map(all.map((e) => [e.uuid, e]));
  const stale = [...byGame.values()].filter((e) => e.search !== searchFor(budget)).length;
  if (stale)
    console.warn(
      `${stale} saved ${budget} analyses come from other search settings; analyse.ts ${budget} redoes them.`,
    );
  return byGame;
}

export const MAIA_FILE = 'maia.jsonl';
export interface SavedMaia {
  uuid: string;
  maia: MaiaResult;
}

/** Only the first move of each line matters for the numbers. */
const compact = (evals: PositionEval[]): PositionEval[] =>
  evals.map((e) => ({
    ...e,
    lines: e.lines.map((line) => ({ ...line, pv: line.pv.slice(0, 1) })) as PositionEval['lines'],
  }));

export async function loadMaiaModel() {
  const session = await InferenceSession.create(`apps/web/public/models/${MAIA_MODEL_FILE}`, {
    intraOpNumThreads: 4,
  });
  return async (tokens: Float32Array, elos: Float32Array, size: number) => {
    const elo = new Tensor('float32', elos, [size]);
    const out = await session.run({
      tokens: new Tensor('float32', tokens, [size, 64, 96]),
      elo_self: elo,
      elo_oppo: elo,
    });
    return out['logits']!.data as Float32Array;
  };
}

if (process.argv[1]?.endsWith('analyse.ts')) {
  const what = process.argv[2] as Budget | 'maia';
  const games = (await sampleGames()).slice(0, Number(process.argv[3] ?? Infinity));
  const started = Date.now();
  let count = 0;
  const log = (total: number) => {
    if (++count % 10 === 0)
      console.log(`${count}/${total}, ${((Date.now() - started) / 60000).toFixed(1)} min`);
  };

  if (what === 'maia') {
    // The model has not changed, so the old games keep their results.
    const done = new Set(readLines<SavedMaia>(MAIA_FILE).map((m) => m.uuid));
    const old = new Map(oldAnalyses().map((g) => [g.uuid, g.maia]));
    const run = await loadMaiaModel();
    const todo = games.filter((g) => !done.has(g.uuid));
    for (const { uuid, parsed } of todo) {
      const maia = old.get(uuid) ?? (await maiaCurves(parsed, run));
      appendLine(MAIA_FILE, { uuid, maia } satisfies SavedMaia);
      log(todo.length);
    }
  } else {
    const nodes = BUDGETS[what];
    if (!nodes) throw new Error('Say what to run: fast, deep, phone or maia');
    const pool = new EnginePool(nodeTransport, Number(process.argv[4] ?? 9));
    const search = searchFor(what);
    const done = new Set(
      [...savedEvals(what).values()].filter((e) => e.search === search).map((e) => e.uuid),
    );
    const todo = games
      .filter((g) => !done.has(g.uuid))
      // Games with chess.com accuracies first: a run that is stopped early is then most useful.
      .sort((a, b) => Number(Boolean(b.game.accuracies)) - Number(Boolean(a.game.accuracies)));
    console.log(`${what}: ${done.size} done, ${todo.length} to do`);
    let next = 0;
    // Two games at a time, so that no engine waits for the last position of a game.
    const lane = async () => {
      while (next < todo.length) {
        const { uuid, parsed, bookPlies } = todo[next++]!;
        const start = Date.now();
        const evals = await evaluateGame(parsed, (task, signal) => pool.run(task, signal), {
          nodes,
          bookPlies,
        });
        appendLine(EVALS_FILE, {
          uuid,
          budget: what,
          search,
          seconds: (Date.now() - start) / 1000,
          evals: compact(evals),
        } satisfies SavedEvals);
        log(todo.length);
      }
    };
    await Promise.all([lane(), lane()]);
  }
  process.exit(0);
}
