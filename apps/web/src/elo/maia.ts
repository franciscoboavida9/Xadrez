import { maiaCurves, type MaiaResult, type ParsedGame } from '@chess-review/core';
import { IS_PHONE } from '../engine/stockfish';
import type { MaiaRequest, MaiaResponse } from './maia.worker';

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

  run(tokens: Float32Array, elos: Float32Array, size: number): Promise<Float32Array> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, tokens, elos, size } satisfies MaiaRequest, [tokens.buffer]);
    });
  }
}

let workers: MaiaWorker[] | null = null;
/** Loads the rating model. The workers stay loaded for the next game. */
export const loadMaia = (): MaiaWorker[] =>
  (workers ??= Array.from({ length: IS_PHONE ? 1 : 3 }, () => new MaiaWorker()));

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
