import { Chess } from 'chess.js';
import build from './engine-build.json';
import { otherColor, type Color, type EngineLine, type PositionEval, type Score } from './types';

/**
 * The Stockfish build the app runs (a file of the `stockfish` package, without extension). The
 * scripts run it too, and vite.config.ts copies it; all three read it from engine-build.json.
 */
export const STOCKFISH_BUILD = build.stockfish;

/** A UCI engine reachable by text lines: a Web Worker in the browser, a child process in Node. */
export interface UciTransport {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (error: Error) => void): void;
  terminate(): void;
}

export interface SearchRequest {
  /** The position to search. */
  fen: string;
  /**
   * How the game reached `fen`: its first position and the moves since (UCI). The engine needs them
   * to see repetitions. Without it, `fen` is searched as if the game had started there.
   */
  history?: { start: string; moves: string[] };
  /** Search budget. Nodes, not time, so a slow device gives the same quality, only later. */
  nodes: number;
  /** Only consider these moves (UCI). */
  moves?: string[];
  /** How many of the best moves get a line of their own (MultiPV), if there are that many. */
  lines?: number;
  /** Called with the best lines so far, best first, each time the engine has looked deeper. */
  onLines?: (lines: PositionEval['lines']) => void;
}
/** Finds the best line. */
export type Search = (request: SearchRequest) => Promise<EngineLine>;
/** One or more searches that belong together and run on the same engine, one after the other. */
export type Task<T> = (search: Search) => Promise<T>;
/** Runs a task on an engine that has forgotten everything, so the result is always the same. */
export type RunTask = <T>(task: Task<T>, signal?: AbortSignal) => Promise<T>;

const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/**
 * Parses a UCI `info` line into a White-POV engine line, its place among the best lines (0 is the
 * best), and whether its score is only a bound. Null if it carries no score.
 */
export function parseLine(
  line: string,
  turn: Color,
): { line: EngineLine; index: number; bound: boolean } | null {
  if (!line.startsWith('info ')) return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pv = /\bpv (.+)$/.exec(line);
  const depth = /\bdepth (\d+)/.exec(line);
  if (!score || !pv || !depth) return null;
  const value = Number(score[2]);
  const parsed: Score =
    score[1] === 'cp'
      ? { kind: 'cp', cp: turn === 'white' ? value : 0 - value }
      : { kind: 'mate', moves: Math.abs(value), winner: value > 0 ? turn : otherColor(turn) };
  return {
    line: { score: parsed, pv: pv[1]!.trim().split(/\s+/), depth: Number(depth[1]) },
    index: Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1) - 1,
    bound: /\b(upper|lower)bound\b/.test(line),
  };
}

/**
 * Result for positions where the game is already over, which engines cannot search. Pass a game
 * with its moves played, instead of a FEN, to also find draws by repetition and the 50-move rule.
 */
export function terminalEval(position: string | Chess): EngineLine | null {
  const chess = typeof position === 'string' ? new Chess(position) : position;
  if (!chess.isGameOver()) return null;
  const score: Score = chess.isCheckmate()
    ? { kind: 'mate', moves: 0, winner: otherColor(turnOf(chess.fen())) }
    : { kind: 'cp', cp: 0 };
  return { score, pv: [], depth: 0 };
}

/**
 * The same for a position of a game, by the game's first position and the moves since (UCI): draws by
 * repetition count too.
 */
export function endOf({ fen, start, moves }: BoardPosition): EngineLine | null {
  // Replaying a long game is slow, and only needed where the position can be there for the third
  // time: after eight half-moves without a capture or a pawn move.
  if (Number(fen.split(' ')[4]) < 8) return terminalEval(fen);
  const chess = new Chess(start);
  for (const uci of moves)
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return terminalEval(chess);
}

export class UciEngine {
  private listener: ((line: string) => void) | null = null;
  private fail: ((error: Error) => void) | null = null;
  private error: Error | null = null;
  private ready: Promise<void> | null = null;
  private multiPv = 1;

  constructor(
    private readonly transport: UciTransport,
    /** After this long without an answer the engine counts as hung. */
    private readonly timeoutMs = 120_000,
  ) {
    transport.onLine((line) => this.listener?.(line));
    transport.onError((error) => {
      this.error = error;
      this.fail?.(error);
    });
  }

  private waitFor(commands: string[], onLine: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.error) return reject(this.error);
      const timer = setTimeout(() => {
        // An engine that stops answering is of no further use.
        this.terminate(new Error('The chess engine stopped responding.'));
      }, this.timeoutMs);
      this.fail = (error) => {
        clearTimeout(timer);
        reject(error);
      };
      this.listener = (line) => {
        if (onLine(line)) {
          clearTimeout(timer);
          this.listener = null;
          this.fail = null;
          resolve();
        }
      };
      for (const command of commands) this.transport.send(command);
    });
  }

  /** Loads the engine. The first search does it too; calling this ahead of it saves time. */
  warmUp(): Promise<void> {
    this.ready ??= (async () => {
      await this.waitFor(['uci'], (line) => line === 'uciok');
      await this.waitFor(['setoption name Hash value 16', 'isready'], (line) => line === 'readyok');
    })();
    return this.ready;
  }

  /** Clears the hash table and everything else learnt from earlier searches. */
  async forget(): Promise<void> {
    await this.warmUp();
    await this.waitFor(['ucinewgame', 'isready'], (line) => line === 'readyok');
  }

  /**
   * One search at a time; the pool takes care of that. Aborting stops it at once and throws, so a
   * search that was cut short never counts as a result.
   */
  async search(
    { fen, history, nodes, moves, lines = 1, onLines }: SearchRequest,
    signal?: AbortSignal,
  ): Promise<EngineLine> {
    await this.warmUp();
    signal?.throwIfAborted();
    const turn = turnOf(fen);
    const seen: { line: EngineLine; bound: boolean }[] = [];
    const top: EngineLine[] = [];
    let chosen = '';
    const position =
      history && history.moves.length > 0
        ? `position fen ${history.start} moves ${history.moves.join(' ')}`
        : `position fen ${fen}`;
    const go = `go nodes ${nodes}${moves ? ` searchmoves ${moves.join(' ')}` : ''}`;
    const setup = lines === this.multiPv ? [] : [`setoption name MultiPV value ${lines}`];
    this.multiPv = lines;
    const stop = () => this.transport.send('stop');
    signal?.addEventListener('abort', stop, { once: true });
    await this.waitFor([...setup, position, go], (raw) => {
      if (raw.startsWith('bestmove')) {
        chosen = raw.split(/\s+/)[1] ?? '';
        return true;
      }
      const parsed = parseLine(raw, turn);
      if (!parsed) return false;
      const { line, index, bound } = parsed;
      if (index === 0) seen.push(parsed);
      // A bound says less than the exact score that is already known for the same move.
      if (!bound || top[index]?.pv[0] !== line.pv[0]) top[index] = line;
      // The lines come in blocks. Halfway through one, a move could be in two places.
      if (index === top.length - 1 && !signal?.aborted)
        onLines?.([...top] as PositionEval['lines']);
      return false;
    }).finally(() => signal?.removeEventListener('abort', stop));
    signal?.throwIfAborted();
    // The move in `bestmove` is the one the engine plays. The last exact score counts if it is for
    // that move, or else the newest score, which may only be a bound.
    const exact = seen.findLast(({ bound }) => !bound)?.line;
    const newest = seen.at(-1)?.line;
    const best = [exact, newest].find((line) => line?.pv[0] === chosen) ?? exact ?? newest;
    if (!best) throw new Error(`The engine returned no evaluation for ${fen}`);
    return best;
  }

  get failed(): boolean {
    return this.error !== null;
  }

  terminate(reason: Error = new DOMException('Engine stopped', 'AbortError')): void {
    this.transport.terminate();
    this.error = reason;
    this.fail?.(this.error);
  }
}

interface Job {
  first: boolean;
  task: Task<unknown>;
  signal: AbortSignal | undefined;
  resolve: (result: unknown) => void;
  reject: (error: unknown) => void;
}

/**
 * Several single-threaded engines that stay loaded and take tasks in order. Every task starts with a
 * cleared engine, so its result does not depend on which engine runs it or on what came before.
 * Cancelled tasks leave the queue, or stop at once if they already started.
 */
export class EnginePool {
  private engines: UciEngine[] = [];
  private idle: UciEngine[] = [];
  private jobs: Job[] = [];

  constructor(
    private readonly create: () => UciTransport,
    readonly size: number,
  ) {}

  /** Fills the pool, in place of engines that crashed too. */
  private start(): void {
    for (const engine of this.engines) if (engine.failed) engine.terminate();
    this.engines = this.engines.filter((engine) => !engine.failed);
    this.idle = this.idle.filter((engine) => !engine.failed);
    while (this.engines.length < this.size) {
      const engine = new UciEngine(this.create());
      this.engines.push(engine);
      this.idle.push(engine);
    }
  }

  async warmUp(): Promise<void> {
    this.start();
    await Promise.all(this.engines.map((engine) => engine.warmUp()));
  }

  /** `first`: before all other tasks that wait, but after earlier ones that are `first` too. */
  run<T>(task: Task<T>, signal?: AbortSignal, first = false): Promise<T> {
    this.start();
    return new Promise((resolve, reject) => {
      const at = first ? this.jobs.findLastIndex((job) => job.first) + 1 : this.jobs.length;
      this.jobs.splice(at, 0, { task, signal, first, resolve: resolve as Job['resolve'], reject });
      this.next();
    });
  }

  private next(): void {
    while (this.idle.length > 0 && this.jobs.length > 0) {
      const job = this.jobs.shift()!;
      if (job.signal?.aborted) job.reject(job.signal.reason);
      else void this.work(this.idle.pop()!, job);
    }
  }

  private async work(engine: UciEngine, job: Job): Promise<void> {
    const search: Search = (request) => engine.search(request, job.signal);
    try {
      await engine.forget();
      const result = await job.task(search);
      this.idle.push(engine);
      job.resolve(result);
    } catch (error) {
      if (!engine.failed) {
        // Nothing is wrong with the engine: the task was cancelled, or it failed for a reason of its
        // own.
        this.idle.push(engine);
      } else {
        engine.terminate();
        if (this.jobs.length > 0) this.start();
      }
      job.reject(error);
    }
    this.next();
  }

  terminate(): void {
    const { engines, jobs } = this;
    this.engines = [];
    this.idle = [];
    this.jobs = [];
    for (const engine of engines) engine.terminate();
    for (const job of jobs) job.reject(new DOMException('Engine stopped', 'AbortError'));
  }
}

/** A position, and how the game got there: its first position and the moves since (UCI). */
export interface BoardPosition {
  fen: string;
  start: string;
  moves: string[];
}

/** Searches the position on the board, and reports its best lines as they get deeper. */
export async function followPosition(
  position: BoardPosition,
  run: RunTask,
  { signal, ...budget }: { nodes: number; lines: number; signal: AbortSignal },
  onEval: (evaluation: PositionEval) => void,
): Promise<void> {
  const { fen, start, moves } = position;
  const over = endOf(position);
  if (over) return onEval({ fen, lines: [over] });
  const onLines = (lines: PositionEval['lines']) => onEval({ fen, lines });
  await run((search) => search({ fen, history: { start, moves }, ...budget, onLines }), signal);
}
