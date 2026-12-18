import { ChessComClient } from '@chess-review/core';

/** The app's one chess.com client, so that all requests queue up together, as chess.com asks. */
export const chesscom = new ChessComClient();
