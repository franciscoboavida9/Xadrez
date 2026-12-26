import type { PieceLetter } from './types';

/** Minimal board used for attack maps and static exchange evaluation. */
export interface Piece {
  type: PieceLetter;
  white: boolean;
}
export type Board = (Piece | null)[];

export const PIECE_VALUE: Record<PieceLetter, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const PIECE_NAME: Record<PieceLetter, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const squareIndex = (square: string): number =>
  (Number(square[1]) - 1) * 8 + square.charCodeAt(0) - 97;
export const squareName = (index: number): string => 'abcdefgh'[index % 8]! + ((index >> 3) + 1);

export function boardFromFen(fen: string): Board {
  const board: Board = Array<Piece | null>(64).fill(null);
  fen
    .split(' ')[0]!
    .split('/')
    .forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') file += Number(ch);
        else {
          const type = ch.toLowerCase() as PieceLetter;
          board[(7 - r) * 8 + file++] = { type, white: ch !== type };
        }
      }
    });
  return board;
}

const KNIGHT = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const STRAIGHT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Squares of every piece of one side that attacks `target`. Pins are ignored. */
export function attackersOf(board: Board, target: number, white: boolean): number[] {
  const file = target % 8;
  const rank = Math.floor(target / 8);
  const found: number[] = [];
  const at = (f: number, r: number): number | null =>
    f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : null;
  const check = (index: number | null, types: string) => {
    const piece = index === null ? null : board[index];
    if (piece && piece.white === white && types.includes(piece.type)) found.push(index!);
  };

  for (const df of [-1, 1]) check(at(file + df, rank + (white ? -1 : 1)), 'p');
  for (const [df, dr] of KNIGHT) check(at(file + df, rank + dr), 'n');
  for (const [dirs, types] of [
    [DIAGONAL, 'bq'],
    [STRAIGHT, 'rq'],
  ] as const)
    for (const [df, dr] of dirs)
      for (let step = 1; step < 8; step++) {
        const index = at(file + df * step, rank + dr * step);
        if (index === null) break;
        const piece = board[index];
        if (!piece) continue;
        if (
          piece.white === white &&
          (types.includes(piece.type) || (step === 1 && piece.type === 'k'))
        )
          found.push(index);
        break;
      }
  return found;
}

/**
 * Static exchange evaluation: material (in pawns) won by capturing on `to` with the piece on
 * `from`, when both sides keep recapturing with their cheapest piece and may stop at any time.
 */
export function staticExchange(board: Board, from: number, to: number): number {
  const copy = board.slice();
  const first = copy[from];
  if (!first) return 0;
  const gains = [copy[to] ? PIECE_VALUE[copy[to].type] : 0];
  let onSquare = first;
  copy[to] = first;
  copy[from] = null;
  let side = !first.white;
  for (;;) {
    const attackers = attackersOf(copy, to, side).sort(
      (a, b) => PIECE_VALUE[copy[a]!.type] - PIECE_VALUE[copy[b]!.type],
    );
    const next = attackers[0];
    if (next === undefined) break;
    const piece = copy[next]!;
    // A king may not capture a defended piece.
    if (piece.type === 'k') {
      const trial = copy.slice();
      trial[to] = piece;
      trial[next] = null;
      if (attackersOf(trial, to, !side).length > 0) break;
    }
    gains.push(PIECE_VALUE[onSquare.type] - gains[gains.length - 1]!);
    onSquare = piece;
    copy[to] = piece;
    copy[next] = null;
    side = !side;
  }
  for (let i = gains.length - 1; i > 0; i--) gains[i - 1] = -Math.max(-gains[i - 1]!, gains[i]!);
  return gains[0]!;
}
