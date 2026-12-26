import {
  evaluateGame,
  findOpening,
  needsMaia,
  parsePgn,
  searchKey,
  STOCKFISH_BUILD,
  STRENGTHS,
  type OpeningBook,
  type PositionEval,
  type RunTask,
  type Strength,
} from '@chess-review/core';
import { deviceNodes, engine, QUICK_NODES } from '../engine/stockfish';
import { runMaia } from '../elo/maia';
import { store } from '../storage';

/** The search on this device, as part of the key of saved engine results. */
const searchOf = (strength: Strength) => searchKey(STOCKFISH_BUILD, deviceNodes(strength));
/** Key of a game's saved engine results. */
export const analysisKey = (gameId: string, strength: Strength) =>
  `${gameId}|${searchOf(strength)}`;

let book: Promise<OpeningBook> | null = null;
export const loadBook = (): Promise<OpeningBook> =>
  (book ??= import('@chess-review/core/openings-data').then(
    (module) => module.default as unknown as OpeningBook,
    (error: unknown) => {
      // The next game tries again.
      book = null;
      throw error;
    },
  ));

/** Gets everything ready in the background, so the first analysis starts at once. */
export function warmUp(): void {
  // A failure here shows up again, with a message, when a game is analysed.
  loadBook().catch(() => undefined);
  engine.warmUp().catch(() => undefined);
  // Positions of analyses that can never be finished any more: the settings changed since.
  store.dropPartialsExcept(STRENGTHS.map(searchOf)).catch(() => undefined);
}

/** What is known so far about a game that is still being analysed. */
export interface LiveAnalysis {
  /** One per position: the final result, or the first look until it is there, or a hole. */
  evals: readonly (PositionEval | undefined)[];
  /** Share of the final results that are there, 0-99: at 100 the saved review takes over. */
  percent: number;
}

/** Runs at most `size` tasks at a time, in order. */
function limited(run: RunTask, size: number): RunTask {
  let free = size;
  const waiting: (() => void)[] = [];
  return async (task, signal) => {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      signal?.throwIfAborted();
      return await run(task, signal);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

/**
 * Runs the engine over one saved game, and the rating model if no player has a rating, as far as
 * their results are not saved yet, and saves them. Each is saved as soon as it is done, so the
 * review shows without waiting for the rating model, which can take long to download. The rating is
 * saved even if the game is left just as it finishes, since it is right either way. A rating model
 * that fails saves nothing, and is tried again next time. Engine results are saved one position at a
 * time, so leaving a game, or an engine failure, loses only the positions that were being searched.
 * Resolves when both are done.
 *
 * A first look at every position runs ahead of the real searches, so there is a whole review to show
 * after a moment. It is only shown, never saved, and does not touch the final results. With a number
 * of `engines` the game is analysed in the background: nobody looks, and it uses only that many.
 */
export async function analyseGame(
  id: string,
  strength: Strength,
  signal: AbortSignal,
  onProgress: (live: LiveAnalysis) => void,
  engines?: number,
): Promise<void> {
  const [record, openings] = await Promise.all([store.getGame(id), loadBook()]);
  signal.throwIfAborted();
  if (!record) return;
  const game = parsePgn(record.pgn);
  const key = analysisKey(id, strength);
  const [saved, savedRating, partial] = await Promise.all([
    store.getAnalysis(key),
    store.getRating(id),
    store.getPartial(key),
  ]);
  // Never rejects, so it cannot go unhandled when the engine fails first.
  const rating =
    savedRating || !needsMaia(game)
      ? null
      : runMaia(game, signal)
          .catch((error: unknown) => {
            // The review works without it, and the Elo falls back to a simpler formula.
            if (!signal.aborted) console.warn('Rating model unavailable:', error);
            return null;
          })
          .then((maia) => maia && store.putRating(id, maia))
          .catch((error: unknown) => console.warn('The rating could not be saved:', error));
  if (saved) return void (await rating);
  // Positions searched on an earlier visit are kept, so a game that was left carries on.
  let warned = false;
  const live = Array.from({ length: game.moves.length + 1 }, (_, i) => partial[i]);
  let share = 0;
  // 100 only once the results are saved and the review can show them.
  const report = () => onProgress({ evals: [...live], percent: Math.min(99, share * 100) });
  const run: RunTask = (task, s) => engine.run(task, s);
  const shared = { bookPlies: findOpening(game, openings).bookPlies, signal, known: partial };
  // Its searches are queued first. If one fails the real ones go on, or fail too and report it.
  if (!engines)
    evaluateGame(game, run, {
      ...shared,
      nodes: QUICK_NODES,
      onEval: (index, evaluation) => {
        live[index] ??= evaluation;
        report();
      },
    }).catch(() => undefined);
  const evals = await evaluateGame(game, engines ? limited(run, engines) : run, {
    ...shared,
    nodes: deviceNodes(strength),
    onEval: (index, evaluation) => {
      live[index] = evaluation;
      // A position that is not saved is searched again next time; nothing else goes wrong.
      store.putPartial(key, index, evaluation).catch((error: unknown) => {
        if (!warned) console.warn('Progress could not be saved:', error);
        warned = true;
      });
    },
    onProgress: (done) => {
      share = done;
      report();
    },
  });
  signal.throwIfAborted();
  await store.putAnalysis({ key, gameId: id, evals, updatedAt: Date.now() });
  await rating;
}
