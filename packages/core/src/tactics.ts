import { Chess, type Square } from 'chess.js';
import { PIECE_VALUE, boardFromFen, squareIndex, staticExchange } from './board';
import type { ParsedMove, PieceLetter } from './types';

export interface Capture {
  square: string;
  piece: PieceLetter;
  /** Material won in pawns once all recaptures on the square are done. */
  gain: number;
}

/** The legal capture that wins the most material for the side to move, if any wins something. */
export function bestCapture(fen: string, ignorePawns = false): Capture | null {
  const board = boardFromFen(fen);
  let best: Capture | null = null;
  for (const move of new Chess(fen).moves({ verbose: true })) {
    if (!move.captured || move.isEnPassant() || (ignorePawns && move.captured === 'p')) continue;
    const gain = staticExchange(board, squareIndex(move.from), squareIndex(move.to));
    if (gain > 0 && (!best || gain > best.gain))
      best = { square: move.to, piece: move.captured, gain };
  }
  return best;
}

/** Net material (in pawns) the mover offers with this move, and the piece offered. */
export function sacrificeOf(move: ParsedMove): { net: number; piece: PieceLetter } | null {
  const capture = bestCapture(move.fenAfter, true);
  if (!capture) return null;
  const net = capture.gain - (move.captured ? PIECE_VALUE[move.captured] : 0);
  return net > 0 ? { net, piece: capture.piece } : null;
}

/** Converts a UCI line to SAN, stopping at the first move that is not legal. */
export function lineToSan(fen: string, uci: string[], max = 8): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (const move of uci.slice(0, max)) {
    try {
      san.push(
        chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }).san,
      );
    } catch {
      break;
    }
  }
  return san;
}

/** The legal moves of the piece on a square. A promotion gives one for each piece to choose. */
export const movesFrom = (fen: string, square: string) =>
  new Chess(fen).moves({ square: square as Square, verbose: true }).map((move) => ({
    uci: move.lan,
    to: move.to as string,
    capture: move.captured !== undefined,
    fenAfter: move.after,
  }));
