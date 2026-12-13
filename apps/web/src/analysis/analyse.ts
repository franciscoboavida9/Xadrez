import {
  evaluateGame,
  findOpening,
  parsePgn,
  type OpeningBook,
  type PositionEval,
} from '@chess-review/core';
import { engine, ENGINE_ID, nodesFor } from '../engine/stockfish';
import { loadMaia, runMaia } from '../elo/maia';
import type { Strength } from '../settings';
import { store } from '../storage';

export const analysisKey = (gameId: string, strength: Strength) =>
  `${gameId}|${ENGINE_ID}|${strength}`;

let book: Promise<OpeningBook> | null = null;
export const loadBook = (): Promise<OpeningBook> =>
  (book ??= import('@chess-review/core/openings-data').then(
    (module) => module.default as unknown as OpeningBook,
  ));

/** Gets everything ready in the background, so the first analysis starts at once. */
export function warmUp(): void {
  void loadBook();
  // A failure here shows up again, with a message, when a game is analysed.
  engine.warmUp().catch(() => undefined);
  loadMaia();
}

/** What is known so far about a game that is still being analysed. */
export interface LiveAnalysis {
  /** One per position; holes are still to come. */
  evals: readonly (PositionEval | undefined)[];
  /** Share of the work done, 0-100. */
  percent: number;
}

/**
 * Runs the engine and the rating model over one saved game and saves the result. If only the rating
 * model is missing, because it could not load last time, only that part is done.
 */
export async function analyseGame(
  id: string,
  strength: Strength,
  signal: AbortSignal,
  onProgress: (live: LiveAnalysis) => void,
): Promise<void> {
  const [record, openings] = await Promise.all([store.getGame(id), loadBook()]);
  signal.throwIfAborted();
  if (!record) return;
  const game = parsePgn(record.pgn);
  const known = new Array<PositionEval | undefined>(game.moves.length + 1);
  const key = analysisKey(id, strength);
  const saved = await store.getAnalysis(key);
  const rating = runMaia(game, signal).catch((error: unknown) => {
    // The review works without it, and the Elo falls back to a simpler formula.
    if (!signal.aborted) console.warn('Rating model unavailable:', error);
    return null;
  });
  if (saved) {
    const maia = await rating;
    if (maia && !signal.aborted) await store.putAnalysis({ ...saved, maia, updatedAt: Date.now() });
    return;
  }
  const evals = await evaluateGame(game, (task, s) => engine.run(task, s), {
    nodes: nodesFor(strength),
    bookPlies: findOpening(game, openings).bookPlies,
    signal,
    onEval: (index, evaluation) => {
      known[index] = evaluation;
    },
    // The rating model runs alongside and can be the last to finish.
    onProgress: (share) => onProgress({ evals: [...known], percent: Math.min(99, share * 100) }),
  });
  const maia = await rating;
  signal.throwIfAborted();
  await store.putAnalysis({
    key,
    gameId: id,
    evals,
    maia,
    updatedAt: Date.now(),
  });
}
