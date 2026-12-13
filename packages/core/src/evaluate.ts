import { Chess } from 'chess.js';
import { needsSecondLine } from './classify';
import { CONFIG } from './config';
import { terminalEval, type Lines, type RunTask, type Search } from './engine';
import type { ParsedGame, ParsedMove, PositionEval, Score } from './types';
import { winPercent } from './winprob';

export interface EvaluateOptions {
  /** Search budget for each position. */
  nodes: number;
  /** Half-moves that are still opening theory. They only need a glance. */
  bookPlies: number;
  signal?: AbortSignal;
  /** Called once for every evaluated position, roughly in game order. */
  onEval?: (index: number, evaluation: PositionEval) => void;
  /** Share of the work done, 0-1. */
  onProgress?: (share: number) => void;
}

const otherMoves = (fen: string, played: string): string[] =>
  new Chess(fen)
    .moves({ verbose: true })
    .map((move) => move.from + move.to + (move.promotion ?? ''))
    .filter((uci) => uci !== played);

/** The best move apart from the one that was played. Looks closer only if it seems much worse. */
async function secondBest(search: Search, move: ParsedMove, [best]: Lines, nodes: number) {
  const moves = otherMoves(move.fenBefore, move.uci);
  if (moves.length === 0) return null;
  const lookUp = async (budget: number) =>
    (await search({ fen: move.fenBefore, nodes: Math.round(budget), moves }))[0];
  const gap = (score: Score) => winPercent(best.score, move.color) - winPercent(score, move.color);
  const second = await lookUp(nodes * CONFIG.search.glance);
  return gap(second.score) >= CONFIG.search.glanceGap ? lookUp(nodes) : second;
}

/**
 * Evaluates every position of a game (moves + 1 results), plus the second-best move where the label
 * depends on it. Every position is a task of its own that starts from a cleared
 * engine, so the same game and budget always give the same result, however many engines there are.
 */
export async function evaluateGame(
  game: ParsedGame,
  run: RunTask,
  { nodes, bookPlies, signal, onEval, onProgress }: EvaluateOptions,
): Promise<PositionEval[]> {
  const fens = [game.initialFen, ...game.moves.map((move) => move.fenAfter)];
  let done = 0;

  const evaluate = async (fen: string, index: number): Promise<PositionEval> => {
    const over = terminalEval(fen);
    if (over) return { fen, lines: [over] };
    const inBook = index < bookPlies;
    // The last book position is the starting point for judging the first real move.
    const budget = inBook ? Math.min(nodes, CONFIG.search.bookNodes) : nodes;
    const move = game.moves[index];
    return run(async (search) => {
      const top = await search({ fen, nodes: budget });
      const result: PositionEval = { fen, lines: [top[0]] };
      if (!move || inBook) return result;
      if (needsSecondLine(move, game.moves[index - 1] ?? null, result)) {
        const second = await secondBest(search, move, top, nodes);
        if (second) result.lines.push(second);
      }
      return result;
    }, signal);
  };

  const evals = await Promise.all(
    fens.map(async (fen, index) => {
      const evaluation = await evaluate(fen, index);
      onEval?.(index, evaluation);
      onProgress?.(++done / fens.length);
      return evaluation;
    }),
  );
  signal?.throwIfAborted();
  return evals;
}
