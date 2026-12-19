import { useEffect, useState } from 'react';
import type { Strength } from '@chess-review/core';
import { analyseGame, type LiveAnalysis } from './analyse';

/** The review redraws at most this often while results stream in. */
const REDRAW_MS = 200;

/**
 * Analyses a game while it is on screen, if `wanted`. Leaving the game stops the analysis.
 * `finished`: this visit's run is over: the engine is done and the rating model is done or failed.
 * `error`: the engine failed on this visit's run. Both belong to one game, strength and attempt.
 */
export function useAnalysis(gameId: string, strength: Strength, wanted: boolean) {
  const [live, setLive] = useState<LiveAnalysis | null>(null);
  const [attempt, setAttempt] = useState(0);
  const run = `${gameId}|${strength}|${attempt}`;
  const [finishedRun, setFinishedRun] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ run: string; message: string } | null>(null);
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
        if (!signal.aborted)
          setFailure({ run, message: cause instanceof Error ? cause.message : String(cause) });
      },
    );
    return () => controller.abort();
  }, [gameId, strength, wanted, attempt, run]);
  const retry = () => setAttempt(attempt + 1);
  const error = failure?.run === run ? failure.message : null;
  return { live, error, retry, finished: finishedRun === run };
}
