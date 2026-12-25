import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { analysisKey } from '../analysis/analyse';
import { useSettings } from '../settings';
import { store, type GameInfo } from '../storage';
import { useStored } from '../storage/hooks';
import { eloPending, type GameNumbers } from './result';
import type { ResultsRequest, ResultsResponse } from './results.worker';
import workerUrl from './results.worker?worker&url';

/**
 * The name of the worker's file changes with everything that is in it: the labels, the accuracy, the
 * Elo and the opening book. So saved results are never older than the rules. The development server
 * always uses the same name, and works them out again on every visit.
 */
const RULES = import.meta.env.DEV ? `dev ${Date.now()}` : workerUrl;
/** The page redraws at most this often while results come in. */
const REDRAW_MS = 200;

/** By analysis key. A finished analysis never changes. Null if it did not work out. */
const known = new Map<string, GameNumbers | null>();
/** The keys that need no asking: the worker has them, or their numbers are final. */
const asked = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let drawn = -REDRAW_MS;

function redraw(): void {
  timer ??= setTimeout(
    () => {
      timer = undefined;
      drawn = performance.now();
      version++;
      for (const listener of listeners) listener();
    },
    drawn + REDRAW_MS - performance.now(),
  );
}

function receive(results: ResultsResponse): void {
  for (const [key, result] of results) {
    known.set(key, result);
    if (!result || eloPending(result)) asked.delete(key);
  }
  redraw();
}

/** Reviewing a game takes about 50 ms, so a worker does it and the page never waits. */
let worker: Worker | null = null;
function startWorker(): Worker {
  const started = new Worker(workerUrl, { type: 'module' });
  started.addEventListener('message', ({ data }: MessageEvent<ResultsResponse>) => receive(data));
  started.addEventListener('error', (event) => {
    console.warn('No results:', event.message);
    started.terminate();
    worker = null;
    // The list works without them. The next visit asks again.
    for (const key of asked) {
      const result = known.get(key);
      if (result && !eloPending(result)) continue;
      known.set(key, result ?? null);
      asked.delete(key);
    }
    redraw();
  });
  return started;
}

export function request(games: ResultsRequest['games']): void {
  const missing = games.filter(({ key }) => !asked.has(key));
  if (!missing.length) return;
  for (const { key } of missing) {
    asked.add(key);
    if (known.get(key) === null) known.delete(key);
  }
  redraw();
  worker ??= startWorker();
  worker.postMessage({ rules: RULES, games: missing } satisfies ResultsRequest);
}
export const numbersOf = (key: string) => known.get(key);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export interface Results {
  /** By game id: null without any, and nothing while they are worked out. */
  numbers: Map<string, GameNumbers | null>;
  /** The ids of the games that are not analysed. */
  todo: Set<string>;
  /** Asks again for what is missing. */
  ask: () => void;
}

/** What is known of these games. Undefined until it is known which of them are analysed. */
export function useResults(games: GameInfo[] | undefined): Results | undefined {
  const { strength } = useSettings();
  const keys = useStored(store.listAnalysisKeys, []);
  const wanted = useMemo(() => {
    if (!games || !keys) return undefined;
    const analysed = new Set(keys);
    return games.map(({ id }) => {
      const key = analysisKey(id, strength);
      return { id, key, analysed: analysed.has(key) };
    });
  }, [games, keys, strength]);
  const ask = useCallback(() => {
    if (wanted)
      request(wanted.filter(({ analysed }) => analysed).map(({ id, key }) => ({ id, key })));
  }, [wanted]);
  useEffect(ask, [ask]);
  const now = useSyncExternalStore(subscribe, () => version);
  return useMemo(() => {
    if (!wanted) return undefined;
    const results: Results = { numbers: new Map(), todo: new Set(), ask };
    for (const { id, key, analysed } of wanted) {
      const result = analysed ? numbersOf(key) : null;
      if (result !== undefined) results.numbers.set(id, result);
      if (!analysed) results.todo.add(id);
    }
    return results;
    // `now` stands for what is new in `known`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, ask, now]);
}
