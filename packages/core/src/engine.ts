import { Chess } from 'chess.js';
import type { Color, EngineLine, Score } from './types';

/** A UCI engine reachable by text lines: a Web Worker in the browser, a child process in Node. */
export interface UciTransport {
  send(line: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (error: Error) => void): void;
  terminate(): void;
}

export interface SearchRequest {
  fen: string;
  /** Search budget. Nodes, not time, so a slow device gives the same quality, only later. */
  nodes: number;
  /** Only consider these moves (UCI). */
  moves?: string[];
}
export type Search = (request: SearchRequest, signal?: AbortSignal) => Promise<EngineLine>;

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');
const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/** Parses a UCI `info` line into a White-POV engine line. Null if it carries no usable score. */
export function parseInfo(line: string, turn: Color): EngineLine | null {
  if (!line.startsWith('info ') || /\b(upper|lower)bound\b/.test(line)) return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const pv = /\bpv (.+)$/.exec(line);
  const depth = /\bdepth (\d+)/.exec(line);
  if (!score || !pv || !depth) return null;
  const value = Number(score[2]);
  const parsed: Score =
    score[1] === 'cp'
      ? { kind: 'cp', cp: turn === 'white' ? value : 0 - value }
      : { kind: 'mate', moves: Math.abs(value), winner: value > 0 ? turn : other(turn) };
  return { score: parsed, pv: pv[1]!.trim().split(/\s+/), depth: Number(depth[1]) };
}

/** Result for positions where the game is already over, which engines cannot search. */
export function terminalEval(fen: string): EngineLine | null {
  const chess = new Chess(fen);
  if (chess.moves().length > 0 && !chess.isInsufficientMaterial()) return null;
  const score: Score = chess.isCheckmate()
    ? { kind: 'mate', moves: 0, winner: other(turnOf(fen)) }
    : { kind: 'cp', cp: 0 };
  return { score, pv: [], depth: 0 };
}

export class UciEngine {
  private listener: ((line: string) => void) | null = null;
  private fail: ((error: Error) => void) | null = null;
  private error: Error | null = null;
  private ready: Promise<void> | null = null;

  constructor(private readonly transport: UciTransport) {
    transport.onLine((line) => this.listener?.(line));
    transport.onError((error) => {
      this.error = error;
      this.fail?.(error);
    });
  }

  private waitFor(commands: string[], onLine: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.error) return reject(this.error);
      this.fail = reject;
      this.listener = (line) => {
        if (onLine(line)) {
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
      await this.waitFor(['setoption name Hash value 16', 'isready'], (line) => line === 'readyok');
    })();
    return this.ready;
  }

  /** Loads the engine ahead of the first search. */
  warmUp(): Promise<void> {
    return this.init();
  }

  /** One search at a time; the pool takes care of that. */
  async search({ fen, nodes, moves }: SearchRequest): Promise<EngineLine> {
    await this.init();
    const turn = turnOf(fen);
    let last: EngineLine | null = null;
    const only = moves ? ` searchmoves ${moves.join(' ')}` : '';
    await this.waitFor([`position fen ${fen}`, `go nodes ${nodes}${only}`], (raw) => {
      last = parseInfo(raw, turn) ?? last;
      return raw.startsWith('bestmove');
    });
    if (!last) throw new Error(`The engine returned no evaluation for ${fen}`);
    return last;
  }

  terminate(): void {
    this.transport.terminate();
    this.error = new DOMException('Engine stopped', 'AbortError');
    this.fail?.(this.error);
  }
}

interface Job {
  request: SearchRequest;
  signal: AbortSignal | undefined;
  resolve: (line: EngineLine) => void;
  reject: (error: unknown) => void;
}

/**
 * Several single-threaded engines that stay loaded and take searches in order. Cancelled searches
 * leave the queue; one that already started is so short that it simply finishes.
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

  /** `urgent` searches go before everything that is waiting. */
  search(request: SearchRequest, signal?: AbortSignal, urgent = false): Promise<EngineLine> {
    this.start();
    return new Promise((resolve, reject) => {
      const job = { request, signal, resolve, reject };
      if (urgent) this.jobs.unshift(job);
      else this.jobs.push(job);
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
    try {
      job.resolve(await engine.search(job.request));
      this.idle.push(engine);
    } catch (error) {
      // A crashed engine is replaced on the next search.
      engine.terminate();
      this.engines = this.engines.filter((other) => other !== engine);
      job.reject(error);
      if (this.jobs.length > 0) this.start();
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
