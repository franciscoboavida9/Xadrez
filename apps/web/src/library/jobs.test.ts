import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJobs, shared } from './jobs';

const MINUTE = 60_000;

describe('coming back', () => {
  let page: EventTarget & { hidden: boolean; hasFocus: () => boolean };
  let focused: boolean;
  let jobs: typeof import('./jobs');
  let start: number;
  const show = (visible: boolean) => {
    page.hidden = !visible;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  const windowEvent = (name: string) => window.dispatchEvent(new Event(name));
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    page = Object.assign(new EventTarget(), { hidden: false, hasFocus: () => focused });
    focused = true;
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', new EventTarget());
    vi.resetModules();
    jobs = await import('./jobs');
    start = jobs.visit.since;
    jobs.trackVisits();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it('checks with every event, until it is stopped', () => {
    const check = vi.fn();
    const stop = jobs.onReturn(check);
    show(false);
    expect(check).not.toHaveBeenCalled();
    show(true);
    windowEvent('focus');
    windowEvent('pageshow');
    expect(check).toHaveBeenCalledTimes(3);
    stop();
    show(true);
    windowEvent('focus');
    windowEvent('pageshow');
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('starts a visit after a minute in another tab or window', () => {
    show(false);
    windowEvent('blur');
    wait(MINUTE);
    show(true);
    expect(jobs.visit.since).toBe(start + MINUTE);
    windowEvent('blur');
    wait(3 * MINUTE);
    windowEvent('focus');
    expect(jobs.visit.since).toBe(start + 4 * MINUTE);
  });

  it('takes a short look away, or a long stay, for the same visit', () => {
    wait(10 * MINUTE);
    windowEvent('blur');
    wait(MINUTE - 1);
    windowEvent('focus');
    wait(10 * MINUTE);
    windowEvent('focus');
    expect(jobs.visit.since).toBe(start);
  });

  it('knows that a page in sight is not in use', () => {
    // Uncovered, while another window has the focus.
    show(false);
    focused = false;
    show(true);
    wait(10 * MINUTE);
    focused = true;
    windowEvent('focus');
    expect(jobs.visit.since).toBe(start + 10 * MINUTE);
  });

  it('starts a visit when a tab that was opened in the background is looked at', () => {
    focused = false;
    jobs.trackVisits();
    wait(20 * MINUTE);
    focused = true;
    show(true);
    expect(jobs.visit.since).toBe(start + 20 * MINUTE);
  });

  it('checks once a minute at most, except in a new visit', async () => {
    wait(MINUTE);
    await jobs.checking('chesscom', Promise.resolve());
    expect(jobs.mayCheck('chesscom')).toBe(false);
    wait(MINUTE);
    expect(jobs.mayCheck('chesscom')).toBe(true);
    await jobs.checking('chesscom', Promise.resolve());
    wait(1000);
    jobs.visit.since = Date.now();
    expect(jobs.mayCheck('chesscom')).toBe(true);
  });

  it('leaves chess.com alone after it refused', async () => {
    const { SiteError } = await import('@chess-review/core');
    await jobs.checking('chesscom', Promise.reject(new SiteError('', 429))).catch(() => {});
    wait(14 * MINUTE);
    jobs.visit.since = Date.now();
    expect(jobs.mayCheck('chesscom')).toBe(false);
    expect(jobs.refusal('chesscom')).toBeInstanceOf(SiteError);
    wait(MINUTE);
    expect(jobs.refusal('chesscom')).toBeNull();
    expect(jobs.mayCheck('chesscom')).toBe(true);
  });

  it('knows about the return when it checks', () => {
    let seen = 0;
    jobs.onReturn(() => (seen = jobs.visit.since));
    show(false);
    wait(5 * MINUTE);
    show(true);
    expect(seen).toBe(start + 5 * MINUTE);
  });
});

/** Work that ends when the test says so. */
function pending() {
  let resolve!: (status: string) => void;
  const promise = new Promise<string>((done) => (resolve = done));
  return { promise, resolve };
}

describe('createJobs', () => {
  let shown: (string | boolean)[];
  let jobs: ReturnType<typeof createJobs>;
  beforeEach(() => {
    shown = [];
    const show = (value: string | boolean) => void shown.push(value);
    jobs = createJobs(show, show);
  });

  it('shows only the result of a quiet check', async () => {
    await jobs.quietly(async () => 'checked');
    expect(shown).toEqual(['checked']);
  });

  it('keeps quiet about a failed check, but not about a failed job', async () => {
    const fail = () => Promise.reject(new Error('offline'));
    await jobs.quietly(fail);
    expect(shown).toEqual([]);
    await jobs.run('Checking', fail);
    expect(shown).toEqual([true, 'Checking', 'Could not sync: offline', false]);
  });

  it('gives two checks at once one request', async () => {
    const work = vi.fn(async () => 'checked');
    const sync = shared(work);
    await Promise.all([jobs.quietly(sync), jobs.quietly(sync)]);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('does not check while a job runs', async () => {
    const work = pending();
    const job = jobs.run('Loading', () => work.promise);
    const check = vi.fn(async () => 'checked');
    await jobs.quietly(check);
    expect(check).not.toHaveBeenCalled();
    work.resolve('loaded');
    await job;
  });

  it('runs a job during a check, and keeps its status', async () => {
    const answer = pending();
    const check = jobs.quietly(() => answer.promise);
    await jobs.run('Loading', async () => 'loaded');
    answer.resolve('checked');
    await check;
    expect(shown).toEqual([true, 'Loading', 'loaded', false]);
  });

  it('gives a sync during a check the answer of that check', async () => {
    const answer = pending();
    const work = vi.fn(() => answer.promise);
    const sync = shared(work);
    const both = [jobs.quietly(sync), jobs.run('Checking', sync)];
    answer.resolve('1 new game');
    await Promise.all(both);
    expect(work).toHaveBeenCalledTimes(1);
    expect(shown).toEqual([true, 'Checking', '1 new game', false]);
    void sync();
    expect(work).toHaveBeenCalledTimes(2);
  });
});
