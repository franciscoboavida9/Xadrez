import { Chess, type Square } from 'chess.js';
import {
  PIECE_VALUE,
  attackersOf,
  boardFromFen,
  squareIndex,
  squareName,
  staticExchange,
} from './board';
import type { Color, ParsedMove, PieceLetter } from './types';

export interface Capture {
  square: string;
  piece: PieceLetter;
  /** Material won in pawns once all recaptures on the square are done. */
  gain: number;
}

/** The legal capture that wins the most material for the side to move, if any wins something. */
export function bestCapture(fen: string, ignorePawns = false): Capture | null {
  const board = boardFromFen(fen);
  const white = fen.split(' ')[1] !== 'b';
  // chess.js needs a few milliseconds to list every legal move, and this runs for most moves of a game.
  // So it is only asked about the pieces that would win something, and usually there are none.
  const winners = new Set<number>();
  board.forEach((piece, to) => {
    if (!piece || piece.white === white || (ignorePawns && piece.type === 'p')) return;
    for (const from of attackersOf(board, to, white))
      if (staticExchange(board, from, to) > 0) winners.add(from);
  });
  if (winners.size === 0) return null;
  const chess = new Chess(fen);
  let best: Capture | null = null;
  // From a8 to h1, like chess.js: of equal captures the first one counts.
  for (const from of [...winners].sort((a, b) => (a ^ 56) - (b ^ 56)))
    for (const move of chess.moves({ square: squareName(from) as Square, verbose: true })) {
      if (!move.captured || move.isEnPassant() || (ignorePawns && move.captured === 'p')) continue;
      const gain = staticExchange(board, from, squareIndex(move.to));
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

/** Material (in pawns) a move takes, or makes by promoting. */
const won = (move: ParsedMove | undefined): number =>
  (move?.captured ? PIECE_VALUE[move.captured] : 0) +
  (move?.promotion ? PIECE_VALUE[move.promotion] - PIECE_VALUE.p : 0);

/** Material (in pawns) that `side` gains over these moves. */
export const materialGain = (moves: ParsedMove[], side: Color): number =>
  moves.reduce((sum, move) => sum + (move.color === side ? won(move) : -won(move)), 0);

/** Half-moves of an engine line that `cutLine` looks at: a mate up to this long is shown whole. */
export const LINE_LENGTH = 11;
/** Other lines stop earlier. Chosen on 1000 bad moves, like the other numbers in `cutLine`. */
const LONGEST_CUT = 9;

/**
 * The start of an engine line, up to where a person sees its point: the mate, the material `side`
 * wins, or else a quiet position. The rest is mostly noise. `start` is what `side` gained in the
 * exchange that was already going on. `gain` includes it, and is infinite for a mate; material that
 * is still being exchanged at the end does not count as won.
 */
export function cutLine(
  line: ParsedMove[],
  side: Color,
  start = 0,
): { moves: ParsedMove[]; gain: number } {
  const mate = line.slice(0, LINE_LENGTH).find((move) => move.san.endsWith('#'));
  if (mate) return { moves: line, gain: mate.color === side ? Infinity : -Infinity };

  const gains = [start];
  for (const move of line) gains.push(gains.at(-1)! + materialGain([move], side));
  const last = Math.min(LONGEST_CUT, line.length);
  const stop = (quiet: (end: number) => boolean): number => {
    let end = 0;
    // The first gain, unless a clearly bigger one follows: a pawn, and then a rook.
    for (let i = 1; i <= last; i++)
      if (gains[i]! >= (end ? gains[end]! + 2 : 1) && quiet(i)) end = i;
    for (let i = 4; !end && i <= last; i++) if (quiet(i)) end = i;
    return end;
  };
  const settled = stop(
    (end) => !won(line[end]) && !won(line[end + 1]) && !bestCapture(line[end - 1]!.fenAfter),
  );
  // A fight that goes on: at least no recapture is cut off, but what it wins is not sure.
  const end = settled || stop((end) => end < line.length && !won(line[end])) || last;
  return { moves: line.slice(0, end), gain: settled ? gains[end]! : Math.min(0, gains[end]!) };
}

/** The legal moves of the piece on a square. A promotion gives one for each piece to choose. */
export const movesFrom = (fen: string, square: string) =>
  new Chess(fen).moves({ square: square as Square, verbose: true }).map((move) => ({
    uci: move.lan,
    to: move.to as string,
    capture: move.captured !== undefined,
    fenAfter: move.after,
  }));
