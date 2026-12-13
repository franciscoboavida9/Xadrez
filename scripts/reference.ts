/**
 * Searches every position of a few dozen games very deeply, once, to have labels to compare with.
 * Native Stockfish, 5M nodes per position, best three moves; the played move gets its own search if
 * it is not one of them. Can be stopped and resumed. Usage: npx tsx scripts/reference.ts [engines]
 */
import { parseInfo, terminalEval, type EngineLine } from '../packages/core/src';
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

class Native {
  private readonly transport = nativeTransport();
  private onLine: (line: string) => void = () => {};
  constructor() {
    this.transport.onLine((line) => this.onLine(line));
    this.transport.send('setoption name Hash value 128');
  }
  search(fen: string, nodes: number, moves?: string): Promise<EngineLine[]> {
    const turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const lines: EngineLine[] = [];
    return new Promise((resolve) => {
      this.onLine = (raw) => {
        const line = parseInfo(raw, turn);
        if (line) lines[Number(/ multipv (\d+)/.exec(raw)?.[1] ?? 1) - 1] = line;
        if (raw.startsWith('bestmove')) resolve(lines);
      };
      this.transport.send('ucinewgame');
      this.transport.send(`setoption name MultiPV value ${moves ? 1 : 3}`);
      this.transport.send(`position fen ${fen}`);
      this.transport.send(`go nodes ${nodes}${moves ? ` searchmoves ${moves}` : ''}`);
    });
  }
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
      const engine = new Native();
      while (next < jobs.length) {
        const count = ++next;
        const { uuid, index, move } = jobs[count - 1]!;
        const lines = await engine.search(move.fenBefore, NODES);
        const played =
          lines.find((line) => line.pv[0] === move.uci) ??
          (await engine.search(move.fenBefore, PLAYED_NODES, move.uci))[0]!;
        appendLine(REFERENCE_FILE, { uuid, index, lines, played } satisfies ReferencePosition);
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
