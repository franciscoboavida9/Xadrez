import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { MAIA_MODEL_FILE, maiaCurves, type MaiaResult, type ParsedGame } from '@chess-review/core';
import { CORES, IS_PHONE } from '../engine/stockfish';
import type { MaiaFiles, MaiaRequest, MaiaResponse } from './maia.worker';

interface Pending {
  resolve: (logits: Float32Array) => void;
  reject: (error: Error) => void;
}

class MaiaWorker {
  private readonly worker = new Worker(new URL('./maia.worker.ts', import.meta.url), {
    type: 'module',
  });
  private readonly waiting = new Map<number, Pending>();
  private nextId = 0;
  /** Set once the worker is of no more use; every request then fails with it. */
  private failure: Error | null = null;

  constructor(onCrash: (failure: Error) => void) {
    this.worker.addEventListener('message', ({ data }: MessageEvent<MaiaResponse>) => {
      const request = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('logits' in data) request?.resolve(data.logits);
      else request?.reject(new Error(data.error));
    });
    // A script that does not load comes without a message.
    this.worker.addEventListener('error', (event) =>
      onCrash(new Error(event.message || 'The rating model stopped')),
    );
  }

  /** Hands the worker the model; with `transfer`, the page's own copy. */
  load(files: MaiaFiles, transfer: boolean): void {
    this.worker.postMessage(files, transfer ? [files.model, files.wasm] : []);
  }

  run(tokens: Float32Array, elos: Float32Array, size: number): Promise<Float32Array> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, tokens, elos, size } satisfies MaiaRequest, [tokens.buffer]);
    });
  }

  stop(failure: Error): void {
    this.failure ??= failure;
    this.worker.terminate();
    for (const { reject } of this.waiting.values()) reject(failure);
    this.waiting.clear();
  }
}

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

interface Pool {
  workers: MaiaWorker[];
  /** Resolves once every worker has the model. */
  ready: Promise<void>;
}

let pool: Pool | null = null;

/** Drops a pool that failed, so that the next game starts afresh. */
function discard(failed: Pool, failure: Error): void {
  if (pool === failed) pool = null;
  for (const worker of failed.workers) worker.stop(failure);
}

/**
 * Loads the rating model. The model and its runtime are downloaded once for all workers, and the
 * workers stay loaded for the next game.
 */
export function loadMaia(): Pool {
  if (pool) return pool;
  const current: Pool = { workers: [], ready: Promise.resolve() };
  const crashed = (failure: Error) => discard(current, failure);
  // On a 12-core laptop a game took as long with 2 workers as with 3, and 0.6 s longer with 1; the
  // engine is the slower part. Each worker holds a copy of the model, and small devices need their
  // cores for the engine.
  const count = IS_PHONE || CORES < 8 ? 1 : 2;
  const workers = Array.from({ length: count }, () => new MaiaWorker(crashed));
  current.workers = workers;
  current.ready = Promise.all([download(`/models/${MAIA_MODEL_FILE}`), download(wasmUrl)]).then(
    ([model, wasm]) =>
      // The last worker takes the page's copy, so the page keeps none.
      workers.forEach((worker, i) => worker.load({ model, wasm }, i === workers.length - 1)),
  );
  // A failure shows up again when a game is rated.
  current.ready.catch((error: unknown) => crashed(toError(error)));
  return (pool = current);
}

/** Rating evidence for both players. After a failure, other than leaving, the next game starts afresh. */
export async function runMaia(game: ParsedGame, signal: AbortSignal): Promise<MaiaResult> {
  const current = loadMaia();
  const { workers } = current;
  let next = 0;
  try {
    await current.ready;
    return await maiaCurves(
      game,
      (tokens, elos, size) => {
        signal.throwIfAborted();
        return workers[next++ % workers.length]!.run(tokens, elos, size);
      },
      { parallel: workers.length },
    );
  } catch (error) {
    // A model that could not be read would fail every time; the next game loads it again.
    if (!signal.aborted) discard(current, toError(error));
    throw error;
  }
}
