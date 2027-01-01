import { ChessComClient, LichessClient } from '@chess-review/core';

/** The app's one client for each site, so that all its requests queue up together, as both ask. */
export const chesscom = new ChessComClient();
export const lichess = new LichessClient();
