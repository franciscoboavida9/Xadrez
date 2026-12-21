import { parsePgn, reviewGame, type ByColor, type Strength } from '@chess-review/core';
import { analysisKey, loadBook } from '../analysis/analyse';
import { store, type GameInfo } from '../storage';

/** By analysis key. A finished analysis never changes, so each is worked out once per visit. */
const known = new Map<string, ByColor<number>>();

/**
 * The app's own accuracy, by game id, of the games that were analysed here. A game it cannot be
 * worked out for is left out: the list works without it.
 */
export async function ownAccuracies(
  games: GameInfo[],
  strength: Strength,
): Promise<Map<string, ByColor<number>>> {
  const keys = games.map((game) => analysisKey(game.id, strength));
  const analyses = await store.getAnalyses(keys.filter((key) => !known.has(key)));
  const book = analyses.length ? await loadBook().catch(() => null) : null;
  for (const { key, gameId, evals } of analyses) {
    const record = await store.getGame(gameId);
    if (!record || !book) continue;
    try {
      const { stats } = reviewGame(parsePgn(record.pgn), evals, book);
      known.set(key, { white: stats.white.accuracy, black: stats.black.accuracy });
    } catch (error) {
      console.warn('No accuracy for game', gameId, error);
    }
  }
  return new Map(
    games.flatMap(({ id }, i) => {
      const accuracy = known.get(keys[i]!);
      return accuracy ? [[id, accuracy] as const] : [];
    }),
  );
}
