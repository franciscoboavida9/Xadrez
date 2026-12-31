import { useEffect, useState } from 'react';
import type { Strength } from '@chess-review/core';
import { store, type RatingRecord } from '../storage';
import { analyseGame, type LiveAnalysis } from './analyse';
import { whileOnScreen } from './onScreen';
import { queue } from './queue';

/** The review redraws at most this often while results stream in. */
const REDRAW_MS = 200;

/**
 * Analyses a game while it is on screen, if `wanted`. Leaving the game stops the analysis, and games
 * in the background wait for it. Used by a component that shows one game at one strength, so nothing
 * here is reset for another.
 * `finished`: this visit's run is over, with the rating that is saved now, or null if the model
 * failed or was not needed. The page's own copy from the store can be a moment behind.
 * `error`: the engine failed on this visit; gone while it is tried again.
 */
export function useAnalysis(gameId: string, strength: Strength, wanted: boolean) {
  const [live, setLive] = useState<LiveAnalysis | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [finished, setFinished] = useState<{ rating: RatingRecord | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let drawn = 0;
    let whole = false;
    let over = false;
    return whileOnScreen(() => {
      if (over) return () => {};
      const controller = new AbortController();
      const { signal } = controller;
      const release = queue.hold();
      analyseGame(gameId, strength, signal, (progress) => {
        const now = performance.now();
        const complete = progress.evals.every(Boolean);
        // After a pause the first look starts again. What is on screen stays until it is whole.
        if (signal.aborted || (whole && !complete)) return;
        // The whole game for the first time is what the user waits for.
        if (now - drawn < REDRAW_MS && whole === complete) return;
        whole = complete;
        drawn = now;
        setLive(progress);
      })
        .then(() => store.getRating(gameId))
        .then(
          (rating) => {
            if (signal.aborted) return;
            over = true;
            setFinished({ rating: rating ?? null });
          },
          (cause: unknown) => {
            if (signal.aborted) return;
            over = true;
            setError(cause instanceof Error ? cause.message : String(cause));
          },
        )
        .finally(release);
      return () => {
        controller.abort();
        release();
      };
    });
  }, [gameId, strength, wanted, attempt]);
  const retry = () => {
    setError(null);
    setAttempt(attempt + 1);
  };
  return { live, error, retry, finished };
}
