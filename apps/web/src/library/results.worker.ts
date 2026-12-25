import type { OpeningBook } from '@chess-review/core';
import { GameStore } from '../storage/indexeddb';
import { eloPending, resultOf, type GameNumbers } from './result';

/** Games whose results the page wants, by analysis key. */
export interface ResultsRequest {
  /** Results that were saved under other rules are worked out again. */
  rules: string;
  games: { key: string; id: string }[];
}
/** Null for a game that they cannot be worked out for. */
export type ResultsResponse = [key: string, result: GameNumbers | null][];

const store = new GameStore();
/** Large, and not needed when every result is saved. */
let book: Promise<OpeningBook> | null = null;
const loadBook = () =>
  (book ??= import('@chess-review/core/openings-data').then(
    (module) => module.default as unknown as OpeningBook,
    (error: unknown) => {
      // The next game tries again.
      book = null;
      throw error;
    },
  ));

async function workOut(key: string, id: string, rules: string): Promise<GameNumbers | null> {
  const [record, analysis, rating] = await Promise.all([
    store.getGame(id),
    store.getAnalysis(key),
    store.getRating(id),
  ]);
  if (!record || !analysis) return null;
  const result = resultOf(record.pgn, analysis.evals, await loadBook(), rating?.maia ?? null);
  if (!eloPending(result)) await store.putResult({ key, rules, result });
  return result;
}

async function answer({ rules, games }: ResultsRequest): Promise<void> {
  const saved = await store.getResults(games.map(({ key }) => key));
  const ready = new Map(
    saved.filter((record) => record.rules === rules).map(({ key, result }) => [key, result]),
  );
  postMessage([...ready] satisfies ResultsResponse);
  for (const { key, id } of games) {
    if (ready.has(key)) continue;
    const result = await workOut(key, id, rules).catch((error: unknown) => {
      console.warn('No result for game', id, error);
      return null;
    });
    postMessage([[key, result]] satisfies ResultsResponse);
  }
}

let last = Promise.resolve();
addEventListener('message', ({ data }: MessageEvent<ResultsRequest>) => {
  // One request after the other. When the database does not open, the page is told by the error.
  last = last.then(() => answer(data));
});
addEventListener('unhandledrejection', ({ reason }) => reportError(reason));
