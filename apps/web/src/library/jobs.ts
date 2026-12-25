/** `work`, but asking again while it runs gives the same answer instead of a second run. */
export function shared<T>(work: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null;
  return () => (running ??= work().finally(() => (running = null)));
}

/**
 * Runs what the user asks for, one job at a time, and checks in between that nobody asked for. Each
 * job returns the status to show.
 */
export function createJobs(setStatus: (status: string) => void, setBusy: (busy: boolean) => void) {
  let working = false;
  let count = 0;
  return {
    async run(message: string, work: () => Promise<string>): Promise<void> {
      if (working) return;
      working = true;
      count++;
      setBusy(true);
      setStatus(message);
      try {
        setStatus(await work());
      } catch (error) {
        setStatus(`Could not sync: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        working = false;
        setBusy(false);
      }
    },
    /** Shows only a good result, and only if the user did not start anything meanwhile. */
    async quietly(work: () => Promise<string>): Promise<void> {
      if (working) return;
      const before = count;
      const status = await work().catch(() => null);
      if (status !== null && count === before) setStatus(status);
    },
  };
}

/** Calls `check` every minute while the page is visible, and when it comes back. Returns a stop. */
export function whileVisible(check: () => void): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => (timer = setInterval(check, 60_000));
  const stop = () => {
    clearInterval(timer);
    timer = undefined;
  };
  const follow = () => {
    if (document.hidden) stop();
    // Coming back can give both events. Only the first one checks, and the minute starts again.
    else if (timer === undefined) {
      start();
      check();
    }
  };
  if (!document.hidden) start();
  document.addEventListener('visibilitychange', follow);
  // Safari can bring a page back from its cache with only this one.
  window.addEventListener('pageshow', follow);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', follow);
    window.removeEventListener('pageshow', follow);
  };
}
