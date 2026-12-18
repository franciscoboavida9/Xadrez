/**
 * Searches every position of a few dozen games very deeply, once, to have labels to compare with.
 * Native Stockfish, 5M nodes per position, best three moves; the played move gets its own search if
 * it is not one of them. Can be stopped and resumed. Usage: npx tsx scripts/reference.ts [engines]
 */
import { terminalEval, UciEngine, type EngineLine } from '../packages/core/src';
import { appendLine, readLines, referenceGames } from './calibration';
import { nativeTransport } from './engine';

export interface ReferencePosition {
  uuid: string;
  /** Index of the move that was played here. */
  index: number;
  /** Best three moves, best first. */
  lines: EngineLine[];
  played: EngineLine;
}
export const REFERENCE_FILE = 'reference.jsonl';
const NODES = 5_000_000;
/** A search of one move needs less than a search that is shared by three. */
const PLAYED_NODES = 2_000_000;

/** Each search starts from a cleared engine, as in the app. */
async function search(engine: UciEngine, fen: string, nodes: number, move?: string) {
  await engine.forget();
  return engine.search(move ? { fen, nodes, moves: [move] } : { fen, nodes, multiPv: 3 });
}

if (process.argv[1]?.endsWith('reference.ts')) {
  const done = new Set(
    readLines<ReferencePosition>(REFERENCE_FILE).map((p) => `${p.uuid}-${p.index}`),
  );
  const games = await referenceGames();
  const jobs = games.flatMap(({ uuid, parsed, bookPlies }) =>
    parsed.moves.flatMap((move, index) =>
      index < bookPlies || terminalEval(move.fenBefore) || done.has(`${uuid}-${index}`)
        ? []
        : [{ uuid, index, move }],
    ),
  );
  console.log(`${games.length} games, ${done.size} positions done, ${jobs.length} to do`);
  const started = Date.now();
  let next = 0;
  await Promise.all(
    Array.from({ length: Number(process.argv[2] ?? 8) }, async () => {
      // A deep search takes seconds; ten minutes means the engine hangs.
      const start = () => new UciEngine(nativeTransport(), { hashMb: 128, timeoutMs: 600_000 });
      let engine = start();
      while (next < jobs.length) {
        const count = ++next;
        const { uuid, index, move } = jobs[count - 1]!;
        try {
          const lines = await search(engine, move.fenBefore, NODES);
          const played =
            lines.find((line) => line.pv[0] === move.uci) ??
            (await search(engine, move.fenBefore, PLAYED_NODES, move.uci))[0];
          appendLine(REFERENCE_FILE, { uuid, index, lines, played } satisfies ReferencePosition);
        } catch (error) {
          // The position is left for the next run; a broken engine is replaced.
          console.warn(`Skipped ${uuid} move ${index}:`, error);
          if (engine.failed) engine = start();
        }
        if (count % 50 === 0)
          console.log(
            count,
            '/',
            jobs.length,
            `${((Date.now() - started) / 60000).toFixed(1)} min`,
          );
      }
    }),
  );
  process.exit(0);
}
