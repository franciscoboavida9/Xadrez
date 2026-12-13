import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbStore } from './indexeddb';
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
  maia: null,
  summary: { version: 1, stats: {} as never, opening: null, worst: [] },
  updatedAt,
});

let count = 0;
let store: IndexedDbStore;
beforeEach(() => {
  store = new IndexedDbStore(`test-${count++}`);
});

describe('IndexedDbStore', () => {
  it('adds only new games, newest first, and tells listeners', async () => {
    const listener = vi.fn();
    store.subscribe(listener);
    expect(await store.addGames([game('1'), game('2', { playedAt: 5 })])).toBe(2);
    expect(await store.addGames([game('1', { pgn: 'changed' })])).toBe(0);
    expect((await store.listGames()).map((g) => g.id)).toEqual(['2', '1']);
    expect((await store.listGames())[0]).not.toHaveProperty('pgn');
    expect((await store.getGame('1'))!.pgn).toBe('1. e4 *');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps evaluations out of the summaries', async () => {
    await store.putAnalysis(analysis('1'));
    expect((await store.getAnalysis('1|sf|fast'))!.evals).toHaveLength(1);
    expect((await store.listSummaries())[0]).not.toHaveProperty('evals');
  });

  it('moves everything to another device and keeps the newer record', async () => {
    await store.addGames([game('1')]);
    await store.putAnalysis(analysis('1', 5));
    await store.putMonth({ id: 'me/2026/11', complete: true });
    const backup = JSON.parse(JSON.stringify(await store.exportAll()));
    const other = new IndexedDbStore(`test-${count++}`);
    await other.putAnalysis(analysis('1', 9));
    await other.importAll(backup);
    expect((await other.getGame('1'))!.pgn).toBe('1. e4 *');
    expect((await other.listGames()).map((g) => g.id)).toEqual(['1']);
    expect((await other.getAnalysis('1|sf|fast'))!.updatedAt).toBe(9);
    expect(await other.listMonths()).toEqual([{ id: 'me/2026/11', complete: true }]);
    await expect(other.importAll({} as never)).rejects.toThrow(/backup/);
  });
});
