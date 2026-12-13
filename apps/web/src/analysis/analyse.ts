import {
  evaluateGame,
  findOpening,
  parsePgn,
  type OpeningBook,
  type PositionEval,
} from '@chess-review/core';
import { engine, ENGINE_ID, nodesFor } from '../engine/stockfish';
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
}

/** What is known so far about a game that is still being analysed. */
export interface LiveAnalysis {
  /** One per position; holes are still to come. */
  evals: readonly (PositionEval | undefined)[];
  /** Share of the work done, 0-100. */
  percent: number;
}

/** Runs the engine over one saved game and saves the result. */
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
  const evals = await evaluateGame(game, (request, s) => engine.search(request, s), {
    nodes: nodesFor(strength),
    bookPlies: findOpening(game, openings).bookPlies,
    parallel: engine.size,
    signal,
    onEval: (index, evaluation) => {
      known[index] = evaluation;
    },
    onProgress: (share) => onProgress({ evals: [...known], percent: share * 100 }),
  });
  await store.putAnalysis({
    key: analysisKey(id, strength),
    gameId: id,
    evals,
    updatedAt: Date.now(),
  });
}
