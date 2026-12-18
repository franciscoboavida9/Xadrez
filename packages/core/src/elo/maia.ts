import { Chess } from 'chess.js';
import { boardFromFen, squareIndex } from '../board';
import type { ByColor, ParsedGame } from '../types';

/**
 * Maia-3 predicts which move a human of a given rating would play. Asking it about every move of a
 * game at many ratings shows which rating explains the moves best. The players' real ratings are
 * never used as input.
 */
export const MAIA_GRID = [600, 1400, 2600] as const;
/** More moves per player do not make the estimate better; the first ones say the most. */
export const MAIA_MOVES = 30;
/** The model file, in apps/web/public/models. */
export const MAIA_MODEL_FILE = 'maia3-5m.fp16.onnx';
/** Everything that decides what `maiaCurves` returns: saved results with another key are out of date. */
export const MAIA_KEY = [MAIA_MODEL_FILE, MAIA_GRID.join('-'), MAIA_MOVES].join('|');

const HISTORY = 8;
const PLANES = 12;
const SQUARES = 64;
export const MAIA_INPUT_SIZE = SQUARES * PLANES * HISTORY;
export const MAIA_POLICY_SIZE = 4352;
const PIECES = 'pnbrqk';

/** 64x12 one-hot board, seen from the side to move (mirrored for Black). */
function encodeBoard(fen: string): Float32Array {
  const out = new Float32Array(SQUARES * PLANES);
  const white = fen.split(' ')[1] !== 'b';
  boardFromFen(fen).forEach((piece, index) => {
    if (!piece) return;
    const square = white ? index : index ^ 56;
    const own = piece.white === white;
    out[square * PLANES + PIECES.indexOf(piece.type) + (own ? 0 : 6)] = 1;
  });
  return out;
}

/** Index of a UCI move in Maia's move list, from the mover's side of the board. */
export function maiaMoveIndex(uci: string, white: boolean): number {
  const flip = white ? 0 : 56;
  const from = squareIndex(uci.slice(0, 2)) ^ flip;
  const to = squareIndex(uci.slice(2, 4)) ^ flip;
  const promotion = uci[4];
  if (!promotion) return from * 64 + to;
  return 4096 + (from % 8) * 32 + (to % 8) * 4 + 'qrbn'.indexOf(promotion);
}

export interface MaiaPosition {
  /** Model input for this position, including the seven before it. */
  tokens: Float32Array;
  legal: number[];
  played: number;
  white: boolean;
}

/**
 * The first `limit` moves of each player that were an actual choice; forced moves say nothing
 * about strength.
 */
export function maiaPositions(game: ParsedGame, limit: number = MAIA_MOVES): MaiaPosition[] {
  const boards: Float32Array[] = [];
  const positions: MaiaPosition[] = [];
  const taken = { white: 0, black: 0 };
  for (const move of game.moves) {
    boards.push(encodeBoard(move.fenBefore));
    if (taken[move.color] >= limit) continue;
    const white = move.color === 'white';
    const legal = new Chess(move.fenBefore)
      .moves({ verbose: true })
      .map((m) => maiaMoveIndex(m.from + m.to + (m.promotion ?? ''), white));
    if (legal.length < 2) continue;
    taken[move.color]++;
    const tokens = new Float32Array(MAIA_INPUT_SIZE);
    for (let h = 0; h < HISTORY; h++) {
      const board = boards[Math.max(0, boards.length - HISTORY + h)]!;
      for (let square = 0; square < SQUARES; square++)
        tokens.set(
          board.subarray(square * PLANES, (square + 1) * PLANES),
          (square * HISTORY + h) * PLANES,
        );
    }
    positions.push({ tokens, legal, played: maiaMoveIndex(move.uci, white), white });
  }
  return positions;
}

/** Log-probability of the played move among the legal ones. */
export function logProbability(logits: ArrayLike<number>, offset: number, p: MaiaPosition): number {
  let max = -Infinity;
  for (const index of p.legal) max = Math.max(max, logits[offset + index]!);
  let sum = 0;
  for (const index of p.legal) sum += Math.exp(logits[offset + index]! - max);
  return logits[offset + p.played]! - max - Math.log(sum);
}

/** Runs the model on a batch of `size` inputs; returns size * MAIA_POLICY_SIZE logits. */
export type MaiaRunner = (
  tokens: Float32Array,
  elos: Float32Array,
  size: number,
) => Promise<ArrayLike<number>>;

/** Average log-probability per move, for every rating in MAIA_GRID. */
export type MaiaCurve = number[];
export interface MaiaResult {
  curves: ByColor<MaiaCurve | null>;
  moves: ByColor<number>;
}

export interface MaiaOptions {
  batchSize?: number;
  /** How many batches may run at the same time. */
  parallel?: number;
  onProgress?: (done: number, total: number) => void;
}

export async function maiaCurves(
  game: ParsedGame,
  run: MaiaRunner,
  { batchSize = 12, parallel = 1, onProgress }: MaiaOptions = {},
): Promise<MaiaResult> {
  const positions = maiaPositions(game);
  const jobs = positions.flatMap((position) => MAIA_GRID.map((elo, g) => ({ position, elo, g })));
  const sums = { white: MAIA_GRID.map(() => 0), black: MAIA_GRID.map(() => 0) };
  let next = 0;
  let done = 0;
  const work = async () => {
    while (next < jobs.length) {
      const batch = jobs.slice(next, next + batchSize);
      next += batchSize;
      const tokens = new Float32Array(batch.length * MAIA_INPUT_SIZE);
      batch.forEach((job, i) => tokens.set(job.position.tokens, i * MAIA_INPUT_SIZE));
      const elos = Float32Array.from(batch, (job) => job.elo);
      const logits = await run(tokens, elos, batch.length);
      batch.forEach(({ position, g }, i) => {
        sums[position.white ? 'white' : 'black'][g]! += logProbability(
          logits,
          i * MAIA_POLICY_SIZE,
          position,
        );
      });
      done += batch.length;
      onProgress?.(done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  const count = (white: boolean) => positions.filter((p) => p.white === white).length;
  const moves = { white: count(true), black: count(false) };
  return {
    moves,
    curves: {
      white: moves.white ? sums.white.map((s) => s / moves.white) : null,
      black: moves.black ? sums.black.map((s) => s / moves.black) : null,
    },
  };
}

/** Highest and lowest answer, and the step between candidate ratings. */
const [LOWEST, MIDDLE, HIGHEST] = MAIA_GRID;
const STEP = 25;

/**
 * Rating that explains the moves best. The curve is close to a parabola, so three ratings are
 * enough to fill in the rest; the answer is the likelihood-weighted average.
 */
export function ratingFromCurve(curve: MaiaCurve, moves: number): number {
  const [low = 0, middle = 0, high = 0] = curve;
  const slope = (middle - low) / (MIDDLE - LOWEST);
  const bend = ((high - middle) / (HIGHEST - MIDDLE) - slope) / (HIGHEST - LOWEST);
  const at = (elo: number) => low + slope * (elo - LOWEST) + bend * (elo - LOWEST) * (elo - MIDDLE);
  const ratings = Array.from(
    { length: (HIGHEST - LOWEST) / STEP + 1 },
    (_, i) => LOWEST + i * STEP,
  );
  const max = Math.max(...ratings.map(at));
  let total = 0;
  let sum = 0;
  for (const rating of ratings) {
    // Moves of one game depend on each other, so each counts as half a piece of evidence.
    const weight = Math.exp(((at(rating) - max) * moves) / 2);
    total += weight;
    sum += weight * rating;
  }
  return sum / total;
}
