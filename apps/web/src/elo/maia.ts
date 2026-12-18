import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { MAIA_MODEL_FILE, maiaCurves, type MaiaResult, type ParsedGame } from '@chess-review/core';
import { IS_PHONE } from '../engine/stockfish';
import type { MaiaFiles, MaiaRequest, MaiaResponse } from './maia.worker';

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

let files: Promise<MaiaFiles> | null = null;
/** Downloads the model and its runtime once, for all workers; after a failure, again next time. */
const downloadFiles = (): Promise<MaiaFiles> =>
  (files ??= Promise.all([download(`/models/${MAIA_MODEL_FILE}`), download(wasmUrl)]).then(
    ([model, wasm]) => ({ model, wasm }),
    (error: unknown) => {
      files = null;
      throw error;
    },
  ));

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
  private loaded: Promise<void> | null = null;

  constructor() {
    this.worker.addEventListener('message', ({ data }: MessageEvent<MaiaResponse>) => {
      const request = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('logits' in data) request?.resolve(data.logits);
      else request?.reject(new Error(data.error));
    });
    this.worker.addEventListener('error', (event) => {
      for (const { reject } of this.waiting.values()) reject(new Error(event.message));
      this.waiting.clear();
      // Start afresh next time.
      workers = null;
    });
  }

  /** Hands the worker its copy of the model. */
  load(): Promise<void> {
    return (this.loaded ??= downloadFiles().then(
      (files) => this.worker.postMessage(files satisfies MaiaFiles),
      (error: unknown) => {
        this.loaded = null;
        throw error;
      },
    ));
  }

  async run(tokens: Float32Array, elos: Float32Array, size: number): Promise<Float32Array> {
    await this.load();
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, tokens, elos, size } satisfies MaiaRequest, [tokens.buffer]);
    });
  }
}

let workers: MaiaWorker[] | null = null;
/** Loads the rating model. The workers stay loaded for the next game. */
export function loadMaia(): MaiaWorker[] {
  if (workers) return workers;
  workers = Array.from({ length: IS_PHONE ? 1 : 3 }, () => new MaiaWorker());
  // A failure shows up again when a game is rated.
  for (const worker of workers) worker.load().catch(() => undefined);
  return workers;
}

/** Rating evidence for both players. */
export function runMaia(game: ParsedGame, signal: AbortSignal): Promise<MaiaResult> {
  const pool = loadMaia();
  let next = 0;
  return maiaCurves(
    game,
    (tokens, elos, size) => {
      signal.throwIfAborted();
      return pool[next++ % pool.length]!.run(tokens, elos, size);
    },
    { parallel: pool.length },
  );
}
