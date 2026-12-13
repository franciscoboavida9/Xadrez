import type { Opening, ParsedGame } from './types';

/** Position (FEN without move counters) to [eco, name], or 0 for an unnamed book position. */
export type OpeningBook = Record<string, [string, string] | 0>;

export const positionKey = (fen: string): string => fen.split(' ').slice(0, 4).join(' ');

/** Number of leading half-moves that are book, plus the last named opening reached. */
export function findOpening(
  game: ParsedGame,
  book: OpeningBook,
): { bookPlies: number; opening: Opening | null } {
  let bookPlies = 0;
  let opening: Opening | null = null;
  for (const move of game.moves) {
    const entry = book[positionKey(move.fenAfter)];
    if (entry === undefined) break;
    bookPlies = move.ply;
    if (entry) opening = { eco: entry[0], name: entry[1] };
  }
  return { bookPlies, opening };
}
