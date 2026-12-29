import {
  parsePgn,
  reviewGame,
  type ByColor,
  type OpeningBook,
  type PositionEval,
} from '@chess-review/core';

/** What the list shows of an analysed game: the same as its summary. */
export interface GameNumbers {
  accuracy: ByColor<number>;
}

export function resultOf(pgn: string, evals: PositionEval[], book: OpeningBook): GameNumbers {
  const { white, black } = reviewGame(parsePgn(pgn), evals, book).stats;
  return { accuracy: { white: white.accuracy, black: black.accuracy } };
}
