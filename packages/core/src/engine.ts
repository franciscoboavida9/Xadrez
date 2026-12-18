import { Chess } from 'chess.js';
import build from './engine-build.json';
import type { Color, EngineLine, Score } from './types';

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
  /** How many of the best moves to score, all in this one search. Default 1. */
  multiPv?: number;
}
/** Best line first. */
export type Lines = [EngineLine, ...EngineLine[]];
export type Search = (request: SearchRequest) => Promise<Lines>;
/** One or more searches that belong together and run on the same engine, one after the other. */
export type Task<T> = (search: Search) => Promise<T>;
/** Runs a task on an engine that has forgotten everything, so the result is always the same. */
export type RunTask = <T>(task: Task<T>, signal?: AbortSignal) => Promise<T>;

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');
const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/**
 * Parses a UCI `info` line into a White-POV engine line, and whether its score is only a bound.
 * Null if it carries no score.
 */
function parseLine(line: string, turn: Color): { line: EngineLine; bound: boolean } | null {
  if (!line.startsWith('info ')) return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pv = /\bpv (.+)$/.exec(line);
  const depth = /\bdepth (\d+)/.exec(line);
  if (!score || !pv || !depth) return null;
  const value = Number(score[2]);
  const parsed: Score =
    score[1] === 'cp'
      ? { kind: 'cp', cp: turn === 'white' ? value : 0 - value }
      : { kind: 'mate', moves: Math.abs(value), winner: value > 0 ? turn : other(turn) };
  return {
    line: { score: parsed, pv: pv[1]!.trim().split(/\s+/), depth: Number(depth[1]) },
    bound: /\b(upper|lower)bound\b/.test(line),
  };
}

/** Parses a UCI `info` line with an exact score into a White-POV engine line; null otherwise. */
export function parseInfo(line: string, turn: Color): EngineLine | null {
  const parsed = parseLine(line, turn);
  return parsed && !parsed.bound ? parsed.line : null;
}

/**
 * Result for positions where the game is already over, which engines cannot search. Pass a game
 * with its moves played, instead of a FEN, to also find draws by repetition and the 50-move rule.
 */
export function terminalEval(position: string | Chess): EngineLine | null {
  const chess = typeof position === 'string' ? new Chess(position) : position;
  if (!chess.isGameOver()) return null;
  const score: Score = chess.isCheckmate()
    ? { kind: 'mate', moves: 0, winner: other(turnOf(chess.fen())) }
    : { kind: 'cp', cp: 0 };
  return { score, pv: [], depth: 0 };
}

/** A search that has not finished after this long is taken to have hung. */
export const SEARCH_TIMEOUT_MS = 120_000;

export interface UciEngineOptions {
  /** After this long without an answer the engine counts as hung. */
  timeoutMs?: number;
  /** Hash table size in MB. */
  hashMb?: number;
}

export class UciEngine {
  private listener: ((line: string) => void) | null = null;
  private fail: ((error: Error) => void) | null = null;
  private error: Error | null = null;
  private ready: Promise<void> | null = null;
  private multiPv = 1;

  private readonly timeoutMs: number;
  private readonly hashMb: number;

  constructor(
    private readonly transport: UciTransport,
    { timeoutMs = SEARCH_TIMEOUT_MS, hashMb = 16 }: UciEngineOptions = {},
  ) {
    this.timeoutMs = timeoutMs;
    this.hashMb = hashMb;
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

  private init(): Promise<void> {
    this.ready ??= (async () => {
      await this.waitFor(['uci'], (line) => line === 'uciok');
      await this.waitFor(
        [`setoption name Hash value ${this.hashMb}`, 'isready'],
        (line) => line === 'readyok',
      );
    })();
    return this.ready;
  }

  /** Loads the engine ahead of the first search. */
  warmUp(): Promise<void> {
    return this.init();
  }

  /** Clears the hash table and everything else learnt from earlier searches. */
  async forget(): Promise<void> {
    await this.init();
    await this.waitFor(['ucinewgame', 'isready'], (line) => line === 'readyok');
  }

  /** One search at a time; the pool takes care of that. */
  async search({ fen, history, nodes, moves, multiPv = 1 }: SearchRequest): Promise<Lines> {
    await this.init();
    const turn = turnOf(fen);
    /** The latest line with an exact score, and the latest line at all, per MultiPV slot. */
    const exact: EngineLine[] = [];
    const latest: EngineLine[] = [];
    let chosen: string | undefined;
    const position =
      history && history.moves.length > 0
        ? `position fen ${history.start} moves ${history.moves.join(' ')}`
        : `position fen ${fen}`;
    const commands = [position];
    if (multiPv !== this.multiPv) commands.unshift(`setoption name MultiPV value ${multiPv}`);
    this.multiPv = multiPv;
    commands.push(`go nodes ${nodes}${moves ? ` searchmoves ${moves.join(' ')}` : ''}`);
    await this.waitFor(commands, (raw) => {
      if (raw.startsWith('bestmove')) {
        chosen = raw.split(/\s+/)[1];
        return true;
      }
      const slot = Number(/ multipv (\d+)/.exec(raw)?.[1] ?? 1) - 1;
      const parsed = parseLine(raw, turn);
      if (!parsed) return false;
      latest[slot] = parsed.line;
      if (!parsed.bound) exact[slot] = parsed.line;
      return false;
    });
    /**
     * Which move a slot holds: for the first, the one in `bestmove`, which the engine plays; for
     * the others, the newest line's, since slots are reordered at every depth. Its score is the
     * last exact one for that move, or else the newest, which may only be a bound.
     */
    const pick = (newest: EngineLine, slot: number): EngineLine => {
      const settled = exact[slot];
      const move = slot === 0 && chosen ? chosen : newest.pv[0];
      if (settled && settled.pv[0] === move) return settled;
      if (newest.pv[0] === move) return newest;
      return settled ?? newest;
    };
    // `filter` skips slots that never had a line; a move is listed once, in its best place.
    const lines = latest.map(pick).filter(Boolean);
    const unique = lines.filter(
      (line, i) => !lines.slice(0, i).some((o) => o.pv[0] === line.pv[0]),
    );
    const [best, ...rest] = unique;
    if (!best) throw new Error(`The engine returned no evaluation for ${fen}`);
    return [best, ...rest];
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
  task: Task<unknown>;
  signal: AbortSignal | undefined;
  resolve: (result: unknown) => void;
  reject: (error: unknown) => void;
}

/**
 * Several single-threaded engines that stay loaded and take tasks in order. Every task starts with a
 * cleared engine, so its result does not depend on which engine runs it or on what came before.
 * Cancelled tasks leave the queue; a search that already started is so short that it simply finishes.
 */
export class EnginePool {
  private engines: UciEngine[] = [];
  private idle: UciEngine[] = [];
  private jobs: Job[] = [];

  constructor(
    private readonly create: () => UciTransport,
    readonly size: number,
  ) {}

  private start(): void {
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

  run<T>(task: Task<T>, signal?: AbortSignal): Promise<T> {
    this.start();
    return new Promise((resolve, reject) => {
      this.jobs.push({ task, signal, resolve: resolve as Job['resolve'], reject });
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
    const search: Search = (request) => {
      job.signal?.throwIfAborted();
      return engine.search(request);
    };
    try {
      await engine.forget();
      const result = await job.task(search);
      this.idle.push(engine);
      job.resolve(result);
    } catch (error) {
      if (!engine.failed) {
        // Nothing is wrong with the engine: the task was cancelled between two searches, or it
        // failed for a reason of its own.
        this.idle.push(engine);
      } else {
        // A crashed engine is replaced on the next search.
        engine.terminate();
        this.engines = this.engines.filter((other) => other !== engine);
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
