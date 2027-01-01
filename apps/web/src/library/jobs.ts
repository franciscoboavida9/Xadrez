import { SiteError } from '@chess-review/core';
import type { Site } from './sites';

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

/** After this long somewhere else, the user may have played a game. */
const AWAY_MS = 60_000;

/** When the user last opened the app, or came back to it after some time. */
export const visit = { since: Date.now() };

const CHECK_GAP_MS = 60_000;
const REFUSED_MS = 15 * 60_000;
/** The last check of the list, and until when a site is left alone after it refused something. */
const never = () => ({ check: 0, refusedUntil: 0, refusal: null as Error | null });
const lasts: Record<Site, ReturnType<typeof never>> = { chesscom: never(), lichess: never() };

/** Remembers a check, for `mayCheck`. */
export function checking<T>(site: Site, work: Promise<T>): Promise<T> {
  lasts[site].check = Date.now();
  return noting(site, work);
}

/** Remembers it when the site refuses this request, for `refusal` and `mayCheck`. */
export async function noting<T>(site: Site, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof SiteError && error.refused) {
      lasts[site].refusedUntil = Date.now() + REFUSED_MS;
      lasts[site].refusal = error;
    }
    throw error;
  }
}

/** What the site refused a request with, for as long as it is left alone. */
export const refusal = (site: Site): Error | null =>
  Date.now() < lasts[site].refusedUntil ? lasts[site].refusal : null;

/** Whether to check without being asked: not over and over, and not when the site has had enough. */
export function mayCheck(site: Site): boolean {
  const now = Date.now();
  const last = lasts[site];
  return now >= last.refusedUntil && (visit.since > last.check || now - last.check >= CHECK_GAP_MS);
}

/** Keeps `visit` up to date, also during a review. */
export function trackVisits(): void {
  // Another window may be in use while this one can be seen, or was opened behind it.
  const inUse = () => (document.hasFocus() ? null : Date.now());
  let left = inUse();
  const leave = () => void (left ??= Date.now());
  window.addEventListener('blur', leave);
  document.addEventListener('visibilitychange', () => document.hidden && leave());
  onReturn(() => {
    if (left !== null && Date.now() - left >= AWAY_MS) visit.since = Date.now();
    left = inUse();
  });
}

/** Calls `check` when the user comes back to the page. Returns a stop. */
export function onReturn(check: () => void): () => void {
  const back = () => void (document.hidden || check());
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  // Safari can bring a page back from its cache with only this one.
  window.addEventListener('pageshow', back);
  return () => {
    document.removeEventListener('visibilitychange', back);
    window.removeEventListener('focus', back);
    window.removeEventListener('pageshow', back);
  };
}
