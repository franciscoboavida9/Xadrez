import { useSyncExternalStore } from 'react';
import { engine } from '../engine/stockfish';
import { getSettings } from '../settings';
import { store } from '../storage';
import { analyseGame, analysisKey, type LiveAnalysis } from './analyse';

export interface QueueState {
  /** Game being analysed now. */
  current: string | null;
  /** What is known about it so far. Stays until the next game, so the review has no gap. */
  live: LiveAnalysis | null;
  /** Background games still to do, in order. */
  waiting: readonly string[];
  /** Background games finished since the batch started. */
  finished: number;
  paused: boolean;
  errors: Readonly<Record<string, string>>;
}

/** The review redraws this often while results stream in. */
const REDRAW_MS = 200;
/** Engines a background batch may use. The rest of the computer stays free. */
const BATCH_ENGINES = 2;

/**
 * Analyses one game at a time. The game on screen always goes first and uses every engine;
 * background games only run while no review is open.
 */
class AnalysisQueue {
  private state: QueueState = {
    current: null,
    live: null,
    waiting: [],
    finished: 0,
    paused: false,
    errors: {},
  };
  private readonly listeners = new Set<() => void>();
  private controller: AbortController | null = null;
  private running = false;
  /** The game on screen, and whether it still needs analysis. */
  private viewed: { id: string; wanted: boolean } | null = null;

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Adds background games. */
  add(gameIds: string[]): void {
    const known = new Set([...this.state.waiting, this.state.current]);
    this.update({
      waiting: [...this.state.waiting, ...gameIds.filter((id) => !known.has(id))],
      paused: false,
    });
    void this.run();
  }

  /** Puts a game on screen and analyses it right away if needed. Returns a function to leave it. */
  view(gameId: string, wanted: boolean): () => void {
    const { current, waiting, errors } = this.state;
    const viewed = { id: gameId, wanted };
    this.viewed = viewed;
    const { [gameId]: _cleared, ...others } = errors;
    // A background game that is interrupted starts over later.
    const interrupted = current && current !== gameId ? [current] : [];
    this.update({
      errors: others,
      waiting: [...interrupted, ...waiting.filter((id) => id !== gameId)],
    });
    // Even the same game restarts, as it was only using the background share of the engines.
    if (current) this.controller?.abort();
    void this.run();
    return () => {
      if (this.viewed !== viewed) return;
      this.viewed = null;
      // Leaving early is fine: the rest is done in the background.
      if (this.state.current === gameId) return;
      void this.run();
    };
  }

  /** Tries the game on screen again after an error. */
  retry(): void {
    if (this.viewed) this.view(this.viewed.id, true);
  }

  pause(): void {
    const { current, waiting } = this.state;
    this.update({ paused: true, waiting: current ? [current, ...waiting] : waiting });
    this.controller?.abort();
  }

  resume(): void {
    this.update({ paused: false });
    void this.run();
  }

  cancel(): void {
    this.update({ waiting: [], paused: false });
    this.controller?.abort();
  }

  private next(): { id: string; background: boolean } | null {
    if (this.viewed) return this.viewed.wanted ? { id: this.viewed.id, background: false } : null;
    const [id, ...waiting] = this.state.waiting;
    if (!id || this.state.paused) return null;
    this.update({ waiting });
    return { id, background: true };
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    for (let job = this.next(); job; job = this.next()) {
      const { id, background } = job;
      const controller = (this.controller = new AbortController());
      this.update({ current: id, live: null });
      try {
        await this.analyse(id, background, controller.signal);
        if (background) this.update({ finished: this.state.finished + 1 });
      } catch (error) {
        if (!controller.signal.aborted)
          this.update({
            errors: {
              ...this.state.errors,
              [id]: error instanceof Error ? error.message : String(error),
            },
          });
      }
      if (this.viewed?.id === id && !controller.signal.aborted) this.viewed.wanted = false;
    }
    this.update({
      current: null,
      ...(this.state.waiting.length === 0 && { finished: 0 }),
    });
    this.running = false;
  }

  private async analyse(id: string, background: boolean, signal: AbortSignal): Promise<void> {
    const { strength } = getSettings();
    const record = await store.getGame(id);
    if (!record || (await store.getAnalysis(analysisKey(id, strength)))) return;
    let drawn = 0;
    await analyseGame(record, {
      strength,
      parallel: background ? Math.min(BATCH_ENGINES, engine.size) : engine.size,
      signal,
      onProgress: (live) => {
        const now = performance.now();
        if (signal.aborted || (now - drawn < REDRAW_MS && live.percent < 99)) return;
        drawn = now;
        this.update({ live });
      },
    });
  }

  private update(change: Partial<QueueState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}

export const queue = new AnalysisQueue();
export const useQueue = () => useSyncExternalStore(queue.subscribe, queue.getState);
