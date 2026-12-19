import { useEffect, useState } from 'react';
import type { Strength } from '@chess-review/core';
import { analyseGame, type LiveAnalysis } from './analyse';

/** The review redraws at most this often while results stream in. */
const REDRAW_MS = 200;

/**
 * Analyses a game while it is on screen, if `wanted`. Leaving the game stops the analysis.
 * `finished`: the engine and the rating model are both done, or failed, on this visit.
 */
export function useAnalysis(gameId: string, strength: Strength, wanted: boolean) {
  const [live, setLive] = useState<LiveAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const run = `${gameId}|${strength}|${attempt}`;
  const [finishedRun, setFinishedRun] = useState<string | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    const { signal } = controller;
    let drawn = 0;
    analyseGame(gameId, strength, signal, (progress) => {
      const now = performance.now();
      if (signal.aborted || (now - drawn < REDRAW_MS && progress.percent < 100)) return;
      drawn = now;
      setLive(progress);
    }).then(
      () => {
        if (!signal.aborted) setFinishedRun(run);
      },
      (cause: unknown) => {
        if (!signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return () => controller.abort();
  }, [gameId, strength, wanted, attempt, run]);
  const retry = () => {
    setError(null);
    setAttempt(attempt + 1);
  };
  return { live, error, retry, finished: finishedRun === run };
}
