/**
 * Analyses the sample games the way the app does (same code, engine and budget) and keeps every
 * position's evaluation in scripts/.cache, so nothing that is fitted later needs the engine again.
 * Can be stopped and resumed.
 *
 *   npx tsx scripts/analyse.ts fast          all 600 games
 *   npx tsx scripts/analyse.ts deep 60       the first 60, to compare budgets (also: phone)
 *   npx tsx scripts/analyse.ts maia-fine     the rating model as the app asks it (no engine needed)
 *   npx tsx scripts/analyse.ts maia          the same at the three ratings the app used before
 *   ... --shard=0/2                           a share of the games, to run several side by side
 *   ... --broad                               the broad set of scripts/collect.ts instead
 *   ... --review                              only the games picked for chess.com's Game Review
 *   ... --accuracies                          the broad-set games with chess.com's accuracies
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
import { appendLine, ARGS, calibrationGames, oldAnalyses, readLines } from './calibration';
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

/** The rating model at the three ratings the app asked before 19 December, for comparisons. */
export const MAIA_FILE = 'maia.jsonl';
export const OLD_GRID = [600, 1400, 2600];
/** The rating model every 300 from 400 to 2800; the app asks it at some of these (MAIA_GRID). */
export const MAIA_FINE_FILE = 'maia-fine.jsonl';
export const FINE_GRID = [400, 700, 1000, 1300, 1600, 1900, 2200, 2500, 2800];
export interface SavedMaia {
  uuid: string;
  maia: MaiaResult;
  /**
   * The model file. Older lines have none: they come from the float16 one, whose estimates are as
   * good as the int8 one's (CALIBRATION.md), so they are not done again.
   */
  model?: string;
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
  const what = ARGS[2] as Budget | 'maia' | 'maia-fine';
  const games = (await calibrationGames()).slice(0, Number(ARGS[3] ?? Infinity));
  const started = Date.now();
  let count = 0;
  const log = (total: number) => {
    if (++count % 10 === 0)
      console.log(`${count}/${total}, ${((Date.now() - started) / 60000).toFixed(1)} min`);
  };

  if (what === 'maia') {
    // Old games keep their results, see SavedMaia.
    const done = new Set(readLines<SavedMaia>(MAIA_FILE).map((m) => m.uuid));
    const old = new Map(oldAnalyses().map((g) => [g.uuid, g.maia]));
    const run = await loadMaiaModel();
    const todo = games.filter((g) => !done.has(g.uuid));
    for (const { uuid, parsed } of todo) {
      const maia = old.get(uuid) ?? (await maiaCurves(parsed, run, { grid: OLD_GRID }));
      appendLine(MAIA_FILE, { uuid, maia, model: MAIA_MODEL_FILE } satisfies SavedMaia);
      log(todo.length);
    }
  } else if (what === 'maia-fine') {
    const done = new Set(readLines<SavedMaia>(MAIA_FINE_FILE).map((m) => m.uuid));
    const run = await loadMaiaModel();
    // --shard=1/2 takes every second game from the first: two runs side by side use more cores.
    const [shard = 0, shards = 1] = (/--shard=(\d+)\/(\d+)/.exec(process.argv.join(' ')) ?? [])
      .slice(1)
      .map(Number);
    const todo = games.filter((g, i) => !done.has(g.uuid) && i % shards === shard);
    for (const { uuid, parsed } of todo) {
      const maia = await maiaCurves(parsed, run, { grid: FINE_GRID });
      appendLine(MAIA_FINE_FILE, { uuid, maia, model: MAIA_MODEL_FILE } satisfies SavedMaia);
      log(todo.length);
    }
  } else {
    const nodes = BUDGETS[what];
    if (!nodes) throw new Error('Say what to run: fast, deep, phone, maia or maia-fine');
    const pool = new EnginePool(nodeTransport, Number(ARGS[4] ?? 9));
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
