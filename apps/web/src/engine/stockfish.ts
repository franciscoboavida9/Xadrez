import { EnginePool, nodesFor, type Strength, type UciTransport } from '@chess-review/core';

const ENGINE_URL = '/engine/stockfish-19-lite-single.js';
/** The engine build, e.g. "stockfish-19-lite-single", as part of the key of saved analyses. */
export const ENGINE = ENGINE_URL.split('/').pop()!.replace(/\.js$/, '');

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

/** Positions searched for each move on this device. */
export const deviceNodes = (strength: Strength): number => nodesFor(strength, IS_PHONE);
