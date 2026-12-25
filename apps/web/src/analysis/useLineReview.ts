import { useEffect, useMemo, useRef, useState } from 'react';
import {
  evaluateGame,
  findOpening,
  needsSecondLine,
  reviewStart,
  type GameReview,
  type ParsedGame,
  type ParsedMove,
  type PositionEval,
} from '@chess-review/core';
import { deviceNodes, engine } from '../engine/stockfish';
import type { ReviewData } from '../review/useReview';
import { useSettings } from '../settings';

/** Positions off the game that were searched, by the moves that lead there and the one played next. */
const searched = new Map<string, PositionEval>();

/**
 * Reviews a line that leaves the game the way the game itself is reviewed:
 * same engine, same budget, same rules. Its labels come in one by one; `failed` means that no more
 * will. Null without a line.
 */
export function useLineReview(
  { game, book, review: { evals } }: Pick<ReviewData, 'game' | 'book' | 'review'>,
  line: ParsedMove[] | null,
): { game: ParsedGame; review: GameReview; failed: boolean } | null {
  const start = line ? line[0]!.ply - 1 : 0;
  const { strength } = useSettings();
  const [found, setFound] = useState(0);
  /** The game with the line that the engine failed on. Opening the line again makes a new one. */
  const [failed, setFailed] = useState<ParsedGame | null>(null);
  const latest = useRef(evals);
  useEffect(() => {
    latest.current = evals;
  });
  const nodes = deviceNodes(strength);
  /** A first look while the game is still being analysed, replaced by the real result later. */
  const first = evals[start];
  const whole = useMemo(
    () => line && { ...game, moves: [...game.moves.slice(0, start), ...line] },
    [game, line, start],
  );
  const lookUp = useMemo(() => {
    if (!whole) return null;
    const { moves } = whole;
    const uci = moves.map((move) => move.uci);
    const keyOf = (index: number, next = uci[index] ?? '') =>
      [nodes, game.initialFen, ...uci.slice(0, index), `>${next}`].join(' ');
    const thin = findOpening(game, book).bookPlies;
    const get = (index: number, saved: readonly PositionEval[]) => {
      if (index < start) return saved[index];
      const exact = searched.get(keyOf(index));
      if (exact) return exact;
      // Searched before it was known which move comes next. Good enough, unless that move makes the
      // second-best one matter, or it was only a glance at an opening position.
      const plain =
        index === start && start >= thin ? saved[start] : searched.get(keyOf(index, ''));
      const next = moves[index];
      const enough =
        plain &&
        (!next ||
          plain.lines.length > 1 ||
          // A draw by repetition ends the game, but the user can play on.
          (plain.lines[0].pv.length > 0 &&
            !needsSecondLine(next, moves[index - 1] ?? null, plain)));
      return enough ? plain : undefined;
    };
    return { keyOf, get };
  }, [whole, nodes, game, book, start]);

  useEffect(() => {
    if (!whole || !lookUp || !first) return;
    const controller = new AbortController();
    evaluateGame(whole, (task, signal) => engine.run(task, signal, true), {
      nodes,
      bookPlies: findOpening(whole, book).bookPlies,
      signal: controller.signal,
      known: Array.from({ length: whole.moves.length + 1 }, (_, i) =>
        lookUp.get(i, latest.current),
      ),
      onEval: (index, evaluation) => {
        searched.set(lookUp.keyOf(index), evaluation);
        setFound((count) => count + 1);
      },
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.warn('This line could not be reviewed:', error);
      setFailed(whole);
    });
    return () => controller.abort();
  }, [whole, lookUp, first, nodes, book]);

  return useMemo(() => {
    if (!whole || !lookUp) return null;
    const known: PositionEval[] = [];
    for (let i = 0; i <= whole.moves.length; i++) {
      const evaluation = lookUp.get(i, evals);
      if (!evaluation) break;
      known.push(evaluation);
    }
    return { game: whole, review: reviewStart(whole, known, book), failed: failed === whole };
    // `found` stands for what is new in `searched`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whole, lookUp, evals, book, found, failed]);
}
