import {
  estimateElo,
  needsMaia,
  parsePgn,
  reviewGame,
  type ByColor,
  type Color,
  type MaiaResult,
  type OpeningBook,
  type ParsedMove,
  type PositionEval,
  type Score,
} from '@chess-review/core';

/** A blunder, with what a board needs to show it. */
export interface Blunder {
  move: ParsedMove;
  /** After the move. */
  score: Score;
  /** Expected points lost, 0-1. */
  loss: number;
}

/** What the lists and charts show of an analysed game: the numbers of its summary. */
export interface GameNumbers {
  accuracy: ByColor<number>;
  /** Null without any moves, and for both while it waits for the rating model. */
  elo: ByColor<number | null>;
  /** The Elo says little then, and so does the accuracy. */
  tooShort: boolean;
  /** Each player's worst one. */
  blunder: ByColor<Blunder | null>;
}

/** Whether the Elo is still to come, like in the summary: nobody has a rating to start from. */
export const eloPending = ({ elo }: GameNumbers) => elo.white === null && elo.black === null;

export function resultOf(
  pgn: string,
  evals: PositionEval[],
  book: OpeningBook,
  maia: MaiaResult | null,
): GameNumbers {
  const game = parsePgn(pgn);
  const { stats, moves } = reviewGame(game, evals, book);
  const { tooShort, ...elo } = estimateElo({ stats, maia, game });
  const worst = (color: Color): Blunder | null => {
    const [first] = moves
      .filter(({ ply, classification }) => {
        return classification === 'blunder' && game.moves[ply - 1]!.color === color;
      })
      .sort((a, b) => b.loss - a.loss);
    if (!first) return null;
    const { ply, loss } = first;
    return { move: game.moves[ply - 1]!, score: evals[ply]!.lines[0].score, loss };
  };
  return {
    accuracy: { white: stats.white.accuracy, black: stats.black.accuracy },
    elo: needsMaia(game) && !maia ? { white: null, black: null } : elo,
    tooShort,
    blunder: { white: worst('white'), black: worst('black') },
  };
}
