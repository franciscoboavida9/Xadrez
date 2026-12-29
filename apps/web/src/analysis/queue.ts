import { useSyncExternalStore } from 'react';
import type { Strength } from '@chess-review/core';
import { BACKGROUND_ENGINES, IS_PHONE } from '../engine/stockfish';
import { getSettings } from '../settings';
import { analyseGame } from './analyse';

export interface QueueState {
  /** The game that is being analysed now; none while the queue waits. */
  current: string | null;
  /** Games still to do, in order. The current one stays in it until it is done. */
  waiting: readonly string[];
  /** Of all games since the queue was last empty. */
  total: number;
  done: number;
  /** What the done ones took together. */
  seconds: number;
  /** Games that could not be analysed. They can be added again. */
  failed: readonly string[];
  paused: boolean;
}

const EMPTY: QueueState = {
  current: null,
  waiting: [],
  total: 0,
  done: 0,
  seconds: 0,
  failed: [],
  paused: false,
};

/** Minutes until the queue is done. `first` is the guess, in seconds per game, before any is done. */
export function minutesLeft(
  { waiting, done, seconds }: Pick<QueueState, 'waiting' | 'done' | 'seconds'>,
  first: number,
): number {
  // The guess counts as two games, so that a very short first one does not say much.
  const each = (2 * first + seconds) / (2 + done);
  return Math.max(1, Math.round((waiting.length * each) / 60));
}

/** After so many failures in a row it is the engine, not the games: the rest waits. */
const MOST_FAILURES = 3;

type Analyse = (id: string, strength: Strength, signal: AbortSignal) => Promise<void>;

/**
 * Analyses many games, one at a time, while the user does something else. Every position is saved as
 * soon as it is known, so a game that is interrupted carries on where it stopped.
 */
export class AnalysisQueue {
  private state = EMPTY;
  private readonly listeners = new Set<() => void>();
  private readonly holds = new Set<symbol>();
  private controller = new AbortController();
  private running = false;
  /** What the current game took so far, also before it was interrupted. */
  private spent = { id: '', seconds: 0 };

  constructor(private readonly analyse: Analyse) {}

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  add(ids: readonly string[]): void {
    const before = this.state.waiting.length ? this.state : { ...EMPTY, paused: this.state.paused };
    const waiting = [...new Set([...before.waiting, ...ids])];
    // One that failed gets another chance, and counts once.
    const failed = before.failed.filter((id) => !waiting.includes(id));
    const total = before.done + failed.length + waiting.length;
    this.update({ ...before, waiting, failed, total });
    void this.run();
  }

  pause(): void {
    this.update({ paused: true });
    this.controller.abort();
  }

  resume(): void {
    this.update({ paused: false });
    void this.run();
  }

  /** Forgets the games that wait. What is analysed already stays. */
  cancel(): void {
    this.update(EMPTY);
    this.controller.abort();
  }

  /** Leaves all engines to something else until the returned function is called. */
  hold(): () => void {
    const hold = Symbol();
    this.holds.add(hold);
    this.controller.abort();
    return () => {
      if (this.holds.delete(hold)) void this.run();
    };
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    let failures = 0;
    for (;;) {
      const [id] = this.state.waiting;
      if (!id || this.state.paused || this.holds.size > 0) break;
      const { signal } = (this.controller = new AbortController());
      this.update({ current: id });
      let failed = false;
      const start = performance.now();
      if (this.spent.id !== id) this.spent = { id, seconds: 0 };
      try {
        let strength;
        // With other settings since, the list looks for another analysis: that one is made too.
        do await this.analyse(id, (strength = getSettings().strength), signal);
        while (strength !== getSettings().strength);
      } catch (error) {
        if (signal.aborted) continue;
        console.warn('Game', id, 'could not be analysed:', error);
        failed = true;
      } finally {
        this.spent.seconds += (performance.now() - start) / 1000;
      }
      const { waiting, done, seconds } = this.state;
      // Cancelled just as it finished.
      if (waiting[0] !== id) continue;
      failures = failed ? failures + 1 : 0;
      this.update({
        waiting: waiting.slice(1),
        ...(failed
          ? { failed: [...this.state.failed, id] }
          : { done: done + 1, seconds: seconds + this.spent.seconds }),
        ...(failures === MOST_FAILURES && { paused: true }),
      });
    }
    this.running = false;
    this.update({ current: null });
  }

  private update(change: Partial<QueueState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

export const queue = new AnalysisQueue((id, strength, signal) =>
  analyseGame(id, strength, signal, () => undefined, BACKGROUND_ENGINES),
);
export const useQueue = () => useSyncExternalStore(queue.subscribe, queue.getState);

// A phone stops a page that is not on screen, in the middle of a search, and the engine then looks
// as if it hangs. Computers go on.
if (IS_PHONE) {
  let release = () => {};
  document.addEventListener('visibilitychange', () => {
    release();
    if (document.hidden) release = queue.hold();
  });
}
