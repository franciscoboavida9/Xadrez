import { Chess } from 'chess.js';
import { needsSecondLine } from './classify';
import { CONFIG } from './config';
import { terminalEval, type Search } from './engine';
import type { ParsedGame, PositionEval, Score } from './types';
import { winPercent } from './winprob';

export interface EvaluateOptions {
  /** Search budget per position. */
  nodes: number;
  /** Half-moves that are still opening theory. They only need a glance. */
  bookPlies: number;
  /** How many searches may wait in the engine pool at the same time. */
  parallel: number;
  signal?: AbortSignal;
  /** Called for every evaluated position, roughly in game order, and again if it is refined. */
  onEval?: (index: number, evaluation: PositionEval) => void;
  /** Share of the work done, 0-1. */
  onProgress?: (share: number) => void;
}

/** The first pass takes about this share of the time. */
const FIRST_PASS = 0.85;

const otherMoves = (fen: string, played: string): string[] =>
  new Chess(fen)
    .moves({ verbose: true })
    .map((move) => move.from + move.to + (move.promotion ?? ''))
    .filter((uci) => uci !== played);

async function inParallel<T>(items: T[], parallel: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const lane = async () => {
    while (next < items.length) await work(items[next++]!);
  };
  await Promise.all(Array.from({ length: parallel }, lane));
}

/**
 * Evaluates every position of a game once (moves + 1 results). Afterwards it looks up the
 * second-best move, but only where that decides between Best, Great and Brilliant.
 */
export async function evaluateGame(
  game: ParsedGame,
  search: Search,
  { nodes, bookPlies, parallel, signal, onEval, onProgress }: EvaluateOptions,
): Promise<PositionEval[]> {
  const fens = [game.initialFen, ...game.moves.map((move) => move.fenAfter)];
  const evals = new Array<PositionEval>(fens.length);
  const save = (index: number, evaluation: PositionEval) => {
    evals[index] = evaluation;
    onEval?.(index, evaluation);
  };

  let done = 0;
  await inParallel([...fens.keys()], parallel, async (index) => {
    const fen = fens[index]!;
    // The last book position is the starting point for judging the first real move.
    const budget = index < bookPlies ? Math.min(nodes, CONFIG.search.bookNodes) : nodes;
    const line = terminalEval(fen) ?? (await search({ fen, nodes: budget }, signal));
    save(index, { fen, lines: [line] });
    onProgress?.((++done / fens.length) * FIRST_PASS);
  });

  const unclear = game.moves.filter(
    (move, i) =>
      move.ply > bookPlies && needsSecondLine(move, game.moves[i - 1] ?? null, evals[i]!),
  );
  let refined = 0;
  await inParallel(unclear, parallel, async (move) => {
    const index = move.ply - 1;
    const { fen, lines } = evals[index]!;
    const moves = otherMoves(fen, move.uci);
    if (moves.length > 0) {
      const lookUp = (budget: number) => search({ fen, nodes: budget, moves }, signal);
      const gap = (score: Score) =>
        winPercent(lines[0].score, move.color) - winPercent(score, move.color);
      let second = await lookUp(Math.round(nodes * CONFIG.search.glance));
      if (gap(second.score) >= CONFIG.search.glanceGap) second = await lookUp(nodes);
      save(index, { fen, lines: [lines[0], second] });
    }
    onProgress?.(FIRST_PASS + (++refined / unclear.length) * (1 - FIRST_PASS));
  });
  signal?.throwIfAborted();
  onProgress?.(1);
  return evals;
}
