import { ChessComError } from '@chess-review/core';

/** `work`, but asking again while it runs gives the same answer instead of a second run. */
export function shared<T>(work: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null;
  return () => (running ??= work().finally(() => (running = null)));
}

/**
 * Runs what the user asks for, one job at a time, and checks in between that nobody asked for. The
 * work returns the status to show.
 */
export function createJobs(setStatus: (status: string) => void, setBusy: (busy: boolean) => void) {
  let working = false;
  let count = 0;
  let quietUntil = 0;
  /** When chess.com says it is too much, the checks nobody asked for wait a while. */
  const failed = (error: unknown) => {
    if (error instanceof ChessComError && error.status === 429)
      quietUntil = Date.now() + 5 * 60_000;
    return null;
  };
  return {
    /** Returns the status of a failure, or null. */
    async run(message: string, work: () => Promise<string>): Promise<string | null> {
      if (working) return null;
      working = true;
      count++;
      setBusy(true);
      setStatus(message);
      try {
        setStatus(await work());
        return null;
      } catch (error) {
        failed(error);
        const status = `Could not sync: ${error instanceof Error ? error.message : String(error)}`;
        setStatus(status);
        return status;
      } finally {
        working = false;
        setBusy(false);
      }
    },
    /** Shows only a good result, and only if the user did not start anything meanwhile. */
    async quietly(work: () => Promise<string>): Promise<void> {
      if (working || Date.now() < quietUntil) return;
      const before = count;
      const status = await work().catch(failed);
      if (status !== null && count === before) setStatus(status);
    },
  };
}

/** Calls `check` every minute while the page is visible, and when it comes back. Returns a stop. */
export function whileVisible(check: () => void): () => void {
  const tick = () => void (document.hidden || check());
  const timer = setInterval(tick, 60_000);
  document.addEventListener('visibilitychange', tick);
  // Safari can bring a page back from its cache with only this one.
  window.addEventListener('pageshow', tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('pageshow', tick);
  };
}
