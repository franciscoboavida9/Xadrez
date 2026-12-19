import {
  EnginePool,
  nodesFor,
  quickNodesFor,
  STOCKFISH_BUILD,
  type Strength,
  type UciTransport,
} from '@chess-review/core';

const ENGINE_URL = `/engine/${STOCKFISH_BUILD}.js`;
/** The engine build, as part of the key of saved analyses. */
export const ENGINE = STOCKFISH_BUILD;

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

export const CORES = navigator.hardwareConcurrency || 4;
/**
 * Phones have slower cores, get warm and run on a battery, so they do less. Decided once per browser
 * and remembered: turning the phone, zooming or detaching a keyboard must not change the saved
 * analyses' keys (`analysisKey`). Phones and foldables have a short side under 720 CSS px; iPads and
 * 2-in-1s count as computers.
 */
export const IS_PHONE = (() => {
  const key = 'chess-review-device';
  const saved = localStorage.getItem(key);
  if (saved) return saved === 'phone';
  const phone =
    matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 720;
  localStorage.setItem(key, phone ? 'phone' : 'computer');
  return phone;
})();

/**
 * Each engine takes about 140 MB, so more than six run only where the browser reports 8 GB or more.
 * Only Chromium browsers do (`deviceMemory`, in GB).
 */
const ROOMY = ((navigator as { deviceMemory?: number }).deviceMemory ?? 0) >= 8;
const MOST_ENGINES = IS_PHONE ? 3 : ROOMY ? 11 : 6;

/** Shared by everything that needs the engine, and kept loaded. One core stays free for the page. */
export const engine = new EnginePool(
  createTransport,
  Math.max(1, Math.min(MOST_ENGINES, CORES - 1)),
);

/** Positions searched for each move on this device. */
export const deviceNodes = (strength: Strength): number => nodesFor(strength, IS_PHONE);
export const QUICK_NODES = quickNodesFor(IS_PHONE);
