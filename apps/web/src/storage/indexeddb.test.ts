import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameStore } from './indexeddb';
import type { AnalysisRecord, GameRecord } from './types';

const game = (id: string, change: Partial<GameRecord> = {}): GameRecord => ({
  id,
  source: 'pgn',
  url: null,
  pgn: '1. e4 *',
  playedAt: 1,
  white: { name: 'a', rating: null },
  black: { name: 'b', rating: null },
  result: '*',
  ending: null,
  timeClass: 'blitz',
  timeControl: null,
  rated: false,
  chesscomAccuracy: null,
  opening: null,
  updatedAt: 1,
  ...change,
});
const analysis = (gameId: string, updatedAt = 1): AnalysisRecord => ({
  key: `${gameId}|sf|fast`,
  gameId,
  evals: [{ fen: 'x', lines: [{ score: { kind: 'cp', cp: 0 }, pv: [], depth: 16 }] }],
  updatedAt,
});

let count = 0;
let store: GameStore;
beforeEach(() => {
  store = new GameStore(`test-${count++}`);
});

describe('GameStore', () => {
  it('adds only new games, newest first, and tells listeners', async () => {
    const listener = vi.fn();
    store.subscribe(listener);
    expect(await store.addGames([game('1'), game('2', { playedAt: 5 })])).toBe(2);
    expect(await store.addGames([game('1', { pgn: 'changed' })])).toBe(0);
    expect((await store.listGames(0)).map((g) => g.id)).toEqual(['2', '1']);
    expect((await store.listGames(0))[0]).not.toHaveProperty('pgn');
    expect((await store.getGame('1'))!.pgn).toBe('1. e4 *');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('lists only games from a given moment on', async () => {
    await store.addGames([game('old', { playedAt: 1 }), game('new', { playedAt: 5 })]);
    expect((await store.listGames(5)).map((g) => g.id)).toEqual(['new']);
  });

  it('keeps one analysis per game and strength', async () => {
    await store.putAnalysis(analysis('1'));
    await store.putAnalysis(analysis('1', 9));
    expect((await store.getAnalysis('1|sf|fast'))!.updatedAt).toBe(9);
    expect(await store.getAnalysis('1|sf|deep')).toBeUndefined();
  });

  it('keeps rating-model results apart from engine results', async () => {
    const maia = {
      curves: { white: [-2, -1.5, -1.8], black: null },
      moves: { white: 3, black: 0 },
    };
    await store.putRating({ key: '1|maia', gameId: '1', maia, updatedAt: 1 });
    expect((await store.getRating('1|maia'))!.maia).toEqual(maia);
    expect(await store.getAnalysis('1|maia')).toBeUndefined();
  });

  it('drops analyses saved by the first version, which can no longer be found', async () => {
    const old = new Dexie('test-old');
    old.version(1).stores({ games: 'id, playedAt', pgns: 'id', analyses: 'key', months: 'id' });
    await old.table('analyses').put({ key: '1|sf19-lite-3|fast', gameId: '1', evals: [] });
    await old.table('months').put({ id: 'me/2026/12', complete: true, games: 1 });
    old.close();
    const upgraded = new GameStore('test-old');
    expect(await upgraded.getAnalysis('1|sf19-lite-3|fast')).toBeUndefined();
    expect(await upgraded.listMonths()).toHaveLength(1);
  });
});
