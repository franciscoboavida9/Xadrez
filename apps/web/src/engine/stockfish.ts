import { EnginePool, type UciTransport } from '@chess-review/core';
import type { Strength } from '../settings';

const ENGINE_URL = '/engine/stockfish-19-lite-single.js';
/** Part of every cache key. Change it when a new engine or budget should replace old results. */
export const ENGINE_ID = 'sf19-lite-1';

function createTransport(): UciTransport {
  const worker = new Worker(ENGINE_URL);
  return {
    send: (line) => worker.postMessage(line),
    onLine: (listener) =>
      worker.addEventListener('message', (event: MessageEvent<unknown>) => {
        if (typeof event.data === 'string') listener(event.data);
      }),
    onError: (listener) =>
      worker.addEventListener('error', (event) =>
        listener(new Error(event.message || 'The chess engine could not start.')),
      ),
    terminate: () => worker.terminate(),
  };
}

const cores = navigator.hardwareConcurrency || 4;
/** Phones have slower cores, get warm and run on a battery, so they do less. */
export const IS_PHONE = matchMedia('(pointer: coarse) and (max-width: 900px)').matches;

/** Shared by everything that needs the engine, and kept loaded. One core stays free for the page. */
export const engine = new EnginePool(
  createTransport,
  Math.max(1, Math.min(IS_PHONE ? 3 : 6, cores - 1)),
);

/** Positions searched per move, see scripts/budget.ts for how the numbers were chosen. */
const NODES: Record<Strength, number> = { fast: 150_000, deep: 500_000 };
export const nodesFor = (strength: Strength): number =>
  IS_PHONE ? NODES[strength] / 2 : NODES[strength];
