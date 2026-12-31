import { useEffect, useState } from 'react';
import { followPosition, type BoardPosition, type PositionEval } from '@chess-review/core';
import { IS_PHONE, LIVE, liveEngine } from './stockfish';

/** The lines change at most this often: at first the engine is deeper every few milliseconds. */
const REDRAW_MS = 100;

/**
 * Best lines for a position while it is on the board, deeper over time. Null turns the engine off.
 * The lines of the position before stay until the new one has its own; `fen` in the result says which
 * position they belong to.
 */
export function useLiveEval(position: BoardPosition | null): PositionEval | null {
  const [result, setResult] = useState<PositionEval | null>(null);
  const on = position !== null;
  const key = position && [position.fen, position.start, ...position.moves].join('|');

  useEffect(() => {
    if (key === null) return;
    const [fen, start, ...moves] = key.split('|') as [string, string, ...string[]];
    let controller = new AbortController();
    let finished = false;
    let drawn = -REDRAW_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let newest: PositionEval;
    const show = (next: PositionEval) => {
      newest = next;
      timer ??= setTimeout(
        () => {
          timer = undefined;
          drawn = performance.now();
          // After a pause the engine starts over, so what is on screen can be deeper for a while.
          setResult((old) =>
            old?.fen === newest.fen && old.lines[0].depth > newest.lines[0].depth ? old : newest,
          );
        },
        drawn + REDRAW_MS - performance.now(),
      );
    };
    const follow = () => {
      controller.abort();
      if (document.hidden || finished) return;
      controller = new AbortController();
      const { signal } = controller;
      followPosition(
        { fen, start, moves },
        (task, s) => liveEngine.run(task, s),
        { ...LIVE, signal },
        show,
      )
        .then(() => (finished = true))
        .catch((error: unknown) => {
          if (signal.aborted) return;
          console.warn('Live engine unavailable:', error);
          clearTimeout(timer);
          setResult(null);
        });
    };
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  useEffect(() => {
    if (!on) return;
    return () => {
      setResult(null);
      if (IS_PHONE) liveEngine.terminate();
    };
  }, [on]);

  return on ? result : null;
}
