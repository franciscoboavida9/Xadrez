import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Strength } from '@chess-review/core';

const settings = vi.hoisted(() => ({ strength: 'fast' as Strength }));
vi.mock('../settings', () => ({ getSettings: () => settings }));
vi.mock('../engine/stockfish', () => ({ BACKGROUND_ENGINES: 2, IS_PHONE: false }));
vi.mock('./analyse', () => ({ analyseGame: vi.fn() }));

const { AnalysisQueue, minutesLeft } = await import('./queue');

/** Every start of an analysis, and how to end the one that runs. */
let started: string[];
let finish: (error?: Error) => Promise<void>;
let queue: InstanceType<typeof AnalysisQueue>;
const settle = () => new Promise((resolve) => setTimeout(resolve));
beforeEach(() => {
  settings.strength = 'fast';
  started = [];
  finish = async () => {};
  queue = new AnalysisQueue((id, strength, signal) => {
    started.push(strength === 'fast' ? id : `${id} ${strength}`);
    return new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason as Error));
      finish = async (error) => {
        if (error) reject(error);
        else resolve();
        await settle();
      };
    });
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
const state = () => {
  const { current, waiting, total, done, failed } = queue.getState();
  return `${current ?? '-'} [${waiting.join(' ')}] ${done}/${total} failed [${failed.join(' ')}]`;
};

describe('the queue', () => {
  it('analyses the games one by one, and keeps the count when it is done', async () => {
    const listener = vi.fn();
    queue.subscribe(listener);
    queue.add(['a', 'b']);
    expect(state()).toBe('a [a b] 0/2 failed []');
    await finish();
    expect(state()).toBe('b [b] 1/2 failed []');
    await finish();
    expect(state()).toBe('- [] 2/2 failed []');
    expect(started).toEqual(['a', 'b']);
    expect(listener).toHaveBeenCalled();
    // The next ones are counted from the start.
    queue.add(['c']);
    expect(state()).toBe('c [c] 0/1 failed []');
  });

  it('adds to what is waiting, and no game twice', async () => {
    queue.add(['a', 'b', 'b']);
    await finish();
    queue.add(['b', 'c']);
    expect(state()).toBe('b [b c] 1/3 failed []');
  });

  it('goes on after a game that fails, and can try it again', async () => {
    queue.add(['a', 'b']);
    await finish(new Error('engine broke'));
    await finish();
    expect(state()).toBe('- [] 1/2 failed [a]');
    queue.add(queue.getState().failed);
    expect(state()).toBe('a [a] 0/1 failed []');
  });

  it('counts a failed game once when it is added again before the others are done', async () => {
    queue.add(['a', 'b']);
    await finish(new Error('engine broke'));
    queue.add(['a']);
    expect(state()).toBe('b [b a] 0/2 failed []');
  });

  it('pauses when game after game fails, and starts counting again', async () => {
    const broken = new Error('engine does not load');
    queue.add(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    await finish(broken);
    await finish(broken);
    await finish();
    await finish(broken);
    await finish(broken);
    expect(queue.getState().paused).toBe(false);
    await finish(broken);
    expect(queue.getState().paused).toBe(true);
    expect(state()).toBe('- [g] 1/7 failed [a b d e f]');
    queue.resume();
    await finish(broken);
    expect(queue.getState().paused).toBe(false);
  });

  it('pauses in the middle of a game, and goes on with the same one', async () => {
    queue.add(['a', 'b']);
    queue.pause();
    await settle();
    expect(state()).toBe('- [a b] 0/2 failed []');
    queue.add(['c']);
    await settle();
    expect(started).toEqual(['a']);
    queue.resume();
    expect(state()).toBe('a [a b c] 0/3 failed []');
    expect(started).toEqual(['a', 'a']);
  });

  it('starts one analysis when it is paused and resumed at once', async () => {
    queue.add(['a']);
    queue.pause();
    queue.resume();
    await settle();
    expect(started).toEqual(['a', 'a']);
    await finish();
    expect(state()).toBe('- [] 1/1 failed []');
  });

  it('forgets everything when it is cancelled, also while paused', async () => {
    queue.add(['a', 'b']);
    queue.cancel();
    await settle();
    expect(state()).toBe('- [] 0/0 failed []');
    queue.add(['c']);
    queue.pause();
    queue.cancel();
    queue.add(['d']);
    await settle();
    expect(state()).toBe('d [d] 0/1 failed []');
    expect(started).toEqual(['a', 'c', 'd']);
  });

  it('waits while a game on screen needs the engines, until the last one is done', async () => {
    queue.add(['a', 'b']);
    const first = queue.hold();
    const second = queue.hold();
    await settle();
    expect(state()).toBe('- [a b] 0/2 failed []');
    first();
    first();
    await settle();
    expect(started).toEqual(['a']);
    second();
    expect(state()).toBe('a [a b] 0/2 failed []');
  });

  it('counts the time of a game with that before an interruption, and not of failed ones', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    queue.add(['a', 'b']);
    now = 4000;
    queue.pause();
    await settle();
    now = 60_000;
    queue.resume();
    now = 63_000;
    await finish();
    expect(queue.getState().seconds).toBe(7);
    now = 90_000;
    await finish(new Error('broken'));
    expect(queue.getState().seconds).toBe(7);
    vi.mocked(performance.now).mockRestore();
  });

  it('does not go on after a hold when it was paused', async () => {
    queue.add(['a']);
    const release = queue.hold();
    queue.pause();
    release();
    await settle();
    expect(started).toEqual(['a']);
  });

  it('analyses the current game again when the settings changed, and the next ones with those', async () => {
    queue.add(['a', 'b']);
    settings.strength = 'deep';
    await finish();
    expect(state()).toBe('a [a b] 0/2 failed []');
    await finish();
    expect(state()).toBe('b [b] 1/2 failed []');
    expect(started).toEqual(['a', 'a deep', 'b deep']);
  });
});

describe('minutesLeft', () => {
  const left = (waiting: number, done: number, seconds: number) =>
    minutesLeft({ waiting: Array<string>(waiting).fill(''), done, seconds }, 10);

  it('starts with the guess and moves to what the games take', () => {
    expect(left(60, 0, 0)).toBe(10);
    expect(left(60, 28, 28 * 25)).toBe(24);
    // One quick game hardly changes the guess.
    expect(left(60, 1, 1)).toBe(7);
  });

  it('never says that no time is left', () => {
    expect(left(1, 0, 0)).toBe(1);
  });
});
