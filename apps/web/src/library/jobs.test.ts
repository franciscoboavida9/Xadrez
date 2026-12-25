import { ChessComError } from '@chess-review/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createJobs, shared, whileVisible } from './jobs';

const MINUTE = 60_000;

describe('whileVisible', () => {
  let page: EventTarget & { hidden: boolean };
  let stop: () => void;
  const check = vi.fn();
  const show = (visible: boolean) => {
    page.hidden = !visible;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    check.mockClear();
    page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', new EventTarget());
    stop = whileVisible(check);
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('checks every minute, but not at once', () => {
    expect(check).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3 * MINUTE);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('does nothing while the page is hidden', () => {
    show(false);
    vi.advanceTimersByTime(10 * MINUTE);
    expect(check).not.toHaveBeenCalled();
  });

  it('checks on coming back, with either event', () => {
    show(false);
    show(true);
    expect(check).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('pageshow'));
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('stops', () => {
    stop();
    show(false);
    show(true);
    window.dispatchEvent(new Event('pageshow'));
    vi.advanceTimersByTime(MINUTE);
    expect(check).not.toHaveBeenCalled();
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
    expect(await jobs.run('Checking', fail)).toBe('Could not sync: offline');
    expect(shown).toEqual([true, 'Checking', 'Could not sync: offline', false]);
  });

  it('pauses the checks for five minutes after a 429, and only then', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const check = vi.fn(async () => 'checked');
    const fail = (error: Error) => () => Promise.reject(error);
    await jobs.quietly(fail(new TypeError('Failed to fetch')));
    await jobs.quietly(fail(new ChessComError('down', 503)));
    await jobs.quietly(check);
    expect(check).toHaveBeenCalledTimes(1);
    for (const ask of [jobs.quietly, (work: () => Promise<string>) => jobs.run('Checking', work)]) {
      check.mockClear();
      await ask(fail(new ChessComError('too much', 429)));
      vi.setSystemTime(Date.now() + 5 * MINUTE - 1);
      await jobs.quietly(check);
      expect(check).not.toHaveBeenCalled();
      vi.setSystemTime(Date.now() + 1);
      await jobs.quietly(check);
      expect(check).toHaveBeenCalledTimes(1);
    }
    vi.useRealTimers();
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
