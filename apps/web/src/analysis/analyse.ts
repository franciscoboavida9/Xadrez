import {
  evaluateGame,
  findOpening,
  parsePgn,
  reviewGame,
  type GameReview,
  type OpeningBook,
  type ParsedGame,
  type PositionEval,
} from '@chess-review/core';
import { loadMaia, runMaia } from '../elo/maia';
import { engine, ENGINE_ID, nodesFor } from '../engine/stockfish';
import type { Strength } from '../settings';
import { store, type AnalysisRecord, type GameRecord, type WorstMove } from '../storage';

/** Raise this when classification rules change, so stored digests are rebuilt. */
export const SUMMARY_VERSION = 1;

export const analysisKey = (gameId: string, strength: Strength) =>
  `${gameId}|${ENGINE_ID}|${strength}`;

let book: Promise<OpeningBook> | null = null;
export const loadBook = (): Promise<OpeningBook> =>
  (book ??= import('@chess-review/core/openings-data').then(
    (module) => module.default as unknown as OpeningBook,
  ));

/** Gets everything ready in the background, so the first review starts at once. */
export function warmUp(): void {
  void loadBook();
  // A failure here shows up again, with a message, when a game is analysed.
  engine.warmUp().catch(() => undefined);
  loadMaia();
}

/** What is known so far about a game that is still being analysed. */
export interface LiveAnalysis {
  gameId: string;
  /** One per position; holes are still to come. */
  evals: readonly (PositionEval | undefined)[];
  /** Share of the work done, 0-100. */
  percent: number;
}

function worstMoves(game: ParsedGame, review: GameReview): WorstMove[] {
  return review.moves
    .flatMap((move, i): WorstMove[] => {
      const { classification, loss, ply } = move;
      if (classification !== 'blunder' && classification !== 'miss' && classification !== 'mistake')
        return [];
      return [{ ply, color: game.moves[i]!.color, san: game.moves[i]!.san, loss, classification }];
    })
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 6);
}

export interface AnalyseOptions {
  strength: Strength;
  /** Engines to use at most. */
  parallel: number;
  signal: AbortSignal;
  onProgress: (live: LiveAnalysis) => void;
}

/** Runs the engine and the rating model over one game and saves the result. */
export async function analyseGame(
  record: GameRecord,
  { strength, parallel, signal, onProgress }: AnalyseOptions,
): Promise<void> {
  const game = parsePgn(record.pgn);
  const openings = await loadBook();
  const live = { evals: new Array<PositionEval | undefined>(game.moves.length + 1), percent: 0 };
  const [evals, maia] = await Promise.all([
    evaluateGame(game, (request, s) => engine.search(request, s), {
      nodes: nodesFor(strength),
      bookPlies: findOpening(game, openings).bookPlies,
      parallel,
      signal,
      onEval: (index, evaluation) => {
        live.evals[index] = evaluation;
      },
      onProgress: (share) => {
        // The rating model runs alongside and can be last to finish.
        live.percent = Math.min(99, share * 100);
        onProgress({ gameId: record.id, evals: [...live.evals], percent: live.percent });
      },
    }),
    runMaia(game, signal).catch((error: unknown) => {
      // The review is still useful without it; the rating falls back to a simpler estimate.
      if (!signal.aborted) console.warn('Rating model unavailable:', error);
      return null;
    }),
  ]);
  signal.throwIfAborted();
  const review = reviewGame(game, evals, openings);
  const analysis: AnalysisRecord = {
    key: analysisKey(record.id, strength),
    gameId: record.id,
    evals,
    maia,
    summary: {
      version: SUMMARY_VERSION,
      stats: review.stats,
      opening: review.opening,
      worst: worstMoves(game, review),
    },
    updatedAt: Date.now(),
  };
  await store.putAnalysis(analysis);
}
