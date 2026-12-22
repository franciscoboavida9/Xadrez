import { useEffect, useState } from 'react';
import type { Strength } from '@chess-review/core';
import { store } from '../storage';
import { analyseGame, type LiveAnalysis } from './analyse';

/** The review redraws at most this often while results stream in. */
const REDRAW_MS = 200;

/**
 * Analyses a game while it is on screen, if `wanted`. Leaving the game stops the analysis. Used by
 * a component that shows one game at one strength, so nothing here is reset for another.
 * `finished`: this visit's run is over and left no rating, so there is none to wait for. A rating
 * that is saved reaches the page through the store, a moment after the run.
 * `error`: the engine failed on this visit; gone while it is tried again.
 */
export function useAnalysis(gameId: string, strength: Strength, wanted: boolean) {
  const [live, setLive] = useState<LiveAnalysis | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const { signal } = controller;
    let drawn = 0;
    analyseGame(gameId, strength, signal, (progress) => {
      const now = performance.now();
      if (signal.aborted || now - drawn < REDRAW_MS) return;
      drawn = now;
      setLive(progress);
    })
      .then(() => store.getRating(gameId))
      .then(
        (rating) => {
          if (!signal.aborted && !rating) setFinished(true);
        },
        (cause: unknown) => {
          if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
        },
      );
    return () => controller.abort();
  }, [gameId, strength, wanted, attempt]);
  const retry = () => {
    setError(null);
    setAttempt(attempt + 1);
  };
  return { live, error, retry, finished };
}
