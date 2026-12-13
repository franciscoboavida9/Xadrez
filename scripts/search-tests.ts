/**
 * Tries out ways of searching on the reference positions with the app's engine and keeps the raw
 * results, so label rules can be compared without searching again. scripts/labels.ts reads them.
 * Usage: npx tsx scripts/search-tests.ts [engines] [quick]
 * `quick` runs only the ways of searching that did well on the first positions.
 */
import { Chess } from 'chess.js';
import { EnginePool, terminalEval, type EngineLine, type Lines } from '../packages/core/src';
import { appendLine, readLines, referenceGames } from './calibration';
import { nodeTransport } from './engine';

export const TESTS_FILE = 'search-tests.jsonl';
export interface SearchTest {
  uuid: string;
  index: number;
  /** Best move by nodes. */
  top: Record<string, EngineLine>;
  /** "nodes for the best move/nodes for the pair": the best and the played move in one search. */
  pair: Record<string, Lines>;
  /** The same, when the played move is the best one: the best of all other moves. */
  others: Record<string, EngineLine>;
}

const K = 1000;
const quick = process.argv[3] === 'quick';
const QUICK = new Set(['150/75', '150/150']);
const PAIRS: [number, number][] = [
  [75, 37.5],
  [75, 75],
  [100, 50],
  [100, 100],
  [150, 75],
  [150, 150],
  [500, 250],
  [500, 500],
];
const OTHERS: [number, number][] = [
  [75, 11.25],
  [75, 75],
  [150, 22.5],
  [150, 75],
  [150, 150],
  [500, 75],
  [500, 500],
];

if (process.argv[1]?.endsWith('search-tests.ts')) {
  const engines = Number(process.argv[2] ?? 9);
  const pool = new EnginePool(nodeTransport, engines);
  const done = new Set(readLines<SearchTest>(TESTS_FILE).map((t) => `${t.uuid}-${t.index}`));
  const jobs = (await referenceGames()).flatMap(({ uuid, parsed, bookPlies }) =>
    [...parsed.moves.map((m) => m.fenBefore), parsed.moves.at(-1)!.fenAfter].flatMap(
      (fen, index) =>
        index < bookPlies || terminalEval(fen) || done.has(`${uuid}-${index}`)
          ? []
          : [{ uuid, index, fen, move: parsed.moves[index] }],
    ),
  );
  console.log(jobs.length, 'positions');
  const started = Date.now();
  let count = 0;
  let next = 0;
  // One position per engine at a time, so that every finished position is saved at once.
  await Promise.all(
    Array.from({ length: engines }, async () => {
      while (next < jobs.length) {
        const { uuid, index, fen, move } = jobs[next++]!;
        const test: SearchTest = { uuid, index, top: {}, pair: {}, others: {} };
        const others = new Chess(fen)
          .moves({ verbose: true })
          .map((m) => m.from + m.to + (m.promotion ?? ''))
          .filter((uci) => uci !== move?.uci);
        for (const a of quick ? [75, 150, 500] : [75, 100, 150, 500]) {
          test.top[a] = await pool.run(async (search) => (await search({ fen, nodes: a * K }))[0]);
          if (!move || others.length === 0) continue;
          const best = test.top[a].pv[0]!;
          if (best !== move.uci) {
            for (const [, b] of PAIRS.filter(
              ([first, b]) => first === a && (!quick || QUICK.has(`${a}/${b}`)),
            ))
              test.pair[`${a}/${b}`] = await pool.run(async (search) => {
                await search({ fen, nodes: a * K });
                return search({ fen, nodes: b * K, moves: [best, move.uci], multiPv: 2 });
              });
          } else
            for (const [, b] of OTHERS.filter(
              ([first, b]) => first === a && (!quick || QUICK.has(`${a}/${b}`)),
            ))
              test.others[`${a}/${b}`] = await pool.run(async (search) => {
                await search({ fen, nodes: a * K });
                return (await search({ fen, nodes: b * K, moves: others }))[0];
              });
        }
        appendLine(TESTS_FILE, test);
        if (++count % 100 === 0)
          console.log(count, `${((Date.now() - started) / 60000).toFixed(1)} min`);
      }
    }),
  );
  process.exit(0);
}
