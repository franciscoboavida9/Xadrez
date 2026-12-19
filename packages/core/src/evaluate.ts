import { Chess } from 'chess.js';
import { needsSecondLine } from './classify';
import { CONFIG } from './config';
import { terminalEval, type Lines, type RunTask, type Search, type SearchRequest } from './engine';
import type { EngineLine, ParsedGame, ParsedMove, PositionEval, Score } from './types';
import { winPercent } from './winprob';

/** How hard the engine looks at each position. */
export type Strength = keyof typeof CONFIG.search.nodes;
export const STRENGTHS = Object.keys(CONFIG.search.nodes) as Strength[];

/** Positions searched for each move. */
export const nodesFor = (strength: Strength, phone = false): number =>
  Math.round(CONFIG.search.nodes[strength] * (phone ? CONFIG.search.phoneShare : 1));
/** Positions searched for each move in the first look. */
export const quickNodesFor = (phone = false): number =>
  Math.round(CONFIG.search.quickNodes * (phone ? CONFIG.search.phoneShare : 1));

/**
 * What decides what `evaluateGame` returns, apart from the game itself: saved results with another
 * key are out of date. The settings are in it; changes to the code or to the opening book need a
 * new `CONFIG.search.version`. Saved positions of an unfinished analysis are kept by this key too.
 */
export function searchKey(engine: string, nodes: number): string {
  const { version, bookNodes, glance, glanceGap } = CONFIG.search;
  // Which positions get a second-best search depends on this border too, and on
  // `brilliant.minWinAfter` and `minSacrifice`: changing those needs a new version.
  const secondLineFrom = CONFIG.great.losingBelow;
  return [engine, `v${version}`, nodes, bookNodes, glance, glanceGap, secondLineFrom].join('|');
}

export interface EvaluateOptions {
  /** Search budget for each position. */
  nodes: number;
  /** Half-moves that are still opening theory. They only need a glance. */
  bookPlies: number;
  signal?: AbortSignal;
  /** Positions already evaluated with the same settings, by index; they are not searched again. */
  known?: readonly (PositionEval | undefined)[];
  /** Called once for every position that is searched, roughly in game order. */
  onEval?: (index: number, evaluation: PositionEval) => void;
  /** Share of the work done, 0-1. Called at once too when some positions are known. */
  onProgress?: (share: number) => void;
}

const otherMoves = (fen: string, played: string): string[] =>
  new Chess(fen)
    .moves({ verbose: true })
    .map((move) => move.from + move.to + (move.promotion ?? ''))
    .filter((uci) => uci !== played);

type History = SearchRequest['history'];

/** The best move apart from the one that was played. Looks closer only if it seems much worse. */
async function secondBest(
  search: Search,
  move: ParsedMove,
  history: History,
  [best]: Lines,
  nodes: number,
) {
  const moves = otherMoves(move.fenBefore, move.uci);
  if (moves.length === 0) return null;
  const lookUp = async (budget: number) =>
    (await search({ fen: move.fenBefore, history, nodes: Math.round(budget), moves }))[0];
  const gap = (score: Score) => winPercent(best.score, move.color) - winPercent(score, move.color);
  const second = await lookUp(nodes * CONFIG.search.glance);
  return gap(second.score) >= CONFIG.search.glanceGap ? lookUp(nodes) : second;
}

/**
 * Positions where the game is over, by index. Replays the game, so that repetitions and the
 * 50-move rule count too, but only for the last position: before it, nobody claimed the draw.
 */
function finished(game: ParsedGame): (EngineLine | null)[] {
  const chess = new Chess(game.initialFen);
  for (const { from, to, promotion } of game.moves)
    chess.move({ from, to, promotion: promotion ?? undefined });
  return [
    terminalEval(game.initialFen),
    ...game.moves.map((move, index) =>
      terminalEval(index === game.moves.length - 1 ? chess : move.fenAfter),
    ),
  ];
}

/**
 * Evaluates every position of a game (moves + 1 results), plus the second-best move where the label
 * depends on it. Every position is a task of its own that starts from a cleared
 * engine, so the same game and budget always give the same result, however many engines there are.
 * The engine also gets the moves that led to each position, so it knows about repetitions. If one
 * position fails, the rest of the game is cancelled. Positions in `known` are taken as they are, so
 * a game that was left halfway carries on where it stopped.
 */
export async function evaluateGame(
  game: ParsedGame,
  run: RunTask,
  { nodes, bookPlies, signal, known = [], onEval, onProgress }: EvaluateOptions,
): Promise<PositionEval[]> {
  const fens = [game.initialFen, ...game.moves.map((move) => move.fenAfter)];
  const uci = game.moves.map((move) => move.uci);
  const over = finished(game);
  let done = fens.filter((_, index) => known[index]).length;
  if (done > 0) onProgress?.(done / fens.length);
  // Cancelled when the caller cancels, or when one position fails: the rest is then of no use.
  const stop = new AbortController();
  const cancel = () => stop.abort(signal?.reason);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });

  const evaluate = async (fen: string, index: number): Promise<PositionEval> => {
    const end = over[index];
    if (end) return { fen, lines: [end] };
    const history: History = { start: game.initialFen, moves: uci.slice(0, index) };
    const inBook = index < bookPlies;
    // The last book position is the starting point for judging the first real move.
    const budget = inBook ? Math.min(nodes, CONFIG.search.bookNodes) : nodes;
    const move = game.moves[index];
    return run(async (search) => {
      const top = await search({ fen, history, nodes: budget });
      const result: PositionEval = { fen, lines: [top[0]] };
      if (!move || inBook) return result;
      if (needsSecondLine(move, game.moves[index - 1] ?? null, result)) {
        const second = await secondBest(search, move, history, top, nodes);
        if (second) result.lines.push(second);
      }
      return result;
    }, stop.signal);
  };

  try {
    const evals = await Promise.all(
      fens.map(async (fen, index) => {
        const saved = known[index];
        if (saved) return saved;
        try {
          const evaluation = await evaluate(fen, index);
          onEval?.(index, evaluation);
          onProgress?.(++done / fens.length);
          return evaluation;
        } catch (error) {
          stop.abort(error);
          throw error;
        }
      }),
    );
    signal?.throwIfAborted();
    return evals;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}
