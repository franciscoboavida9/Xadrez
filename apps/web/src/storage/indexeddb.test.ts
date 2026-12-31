import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAIA_KEY } from '@chess-review/core';
import { GameStore } from './indexeddb';
import type { AnalysisRecord, GameRecord, ResultRecord } from './types';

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
  chesscomAccuracy: null,
  opening: null,
  ...change,
});
const analysis = (gameId: string, depth = 16): AnalysisRecord => ({
  key: `${gameId}|sf|fast`,
  gameId,
  evals: [{ fen: 'x', lines: [{ score: { kind: 'cp', cp: 0 }, pv: [], depth }] }],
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

  it('does not disturb an open game with the results of others', async () => {
    const open = vi.fn();
    const list = vi.fn();
    store.subscribe(open, '1');
    const stop = store.subscribe(list);
    await store.putAnalysis(analysis('2'));
    expect([open, list].map((f) => f.mock.calls.length)).toEqual([0, 1]);
    await store.putAnalysis(analysis('1'));
    await store.addGames([game('3')]);
    expect([open, list].map((f) => f.mock.calls.length)).toEqual([2, 3]);
    stop();
    await store.putAnalysis(analysis('1'));
    expect([open, list].map((f) => f.mock.calls.length)).toEqual([3, 3]);
  });

  it('tells the other tabs', async () => {
    const heard = vi.fn();
    new GameStore(`test-${count - 1}`).subscribe(heard);
    await store.addGames([game('new')]);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledOnce());
  });

  it('finds a profile whatever the capitals', async () => {
    await store.putProfile({ username: 'me', avatar: null, country: 'PT', updatedAt: 1 });
    expect((await store.getProfile('Me'))?.country).toBe('PT');
  });

  it('lists only games from a given moment on', async () => {
    await store.addGames([game('old', { playedAt: 1 }), game('new', { playedAt: 5 })]);
    expect((await store.listGames(5)).map((g) => g.id)).toEqual(['new']);
  });

  it('keeps one analysis per game and strength', async () => {
    await store.putAnalysis(analysis('1'));
    await store.putAnalysis(analysis('1', 9));
    expect((await store.getAnalysis('1|sf|fast'))!.evals[0]!.lines[0].depth).toBe(9);
    expect(await store.getAnalysis('1|sf|deep')).toBeUndefined();
  });

  it('keeps the positions of an unfinished analysis until it is finished', async () => {
    const [position] = analysis('1').evals;
    await store.putPartial('1|sf|fast', 2, position!);
    await store.putPartial('1|sf|fast', 0, position!);
    await store.putPartial('1|sf|deep', 1, position!);
    // A key that starts the same is another analysis.
    await store.putPartial('1|sf|fast2', 1, position!);
    const known = await store.getPartial('1|sf|fast');
    expect(known).toHaveLength(3);
    expect([0, 1, 2].map((i) => i in known)).toEqual([true, false, true]);
    await store.putAnalysis(analysis('1'));
    expect(await store.getPartial('1|sf|fast')).toEqual([]);
    expect(await store.getPartial('1|sf|deep')).toHaveLength(2);
  });

  it('forgets analyses made with other settings', async () => {
    const [position] = analysis('1').evals;
    await store.putPartial('1|sf|fast', 0, position!);
    await store.putPartial('2|sf|old', 0, position!);
    const result = { rules: 'a', result: {} } as ResultRecord;
    for (const key of ['1|sf|fast', '2|sf|old']) {
      await store.putAnalysis({ ...analysis(key[0]!), key: key.replace(/^./, '3') });
      await store.putResult({ ...result, key: key.replace(/^./, '3') });
    }
    await store.dropSearchesExcept(['sf|fast', 'sf|deep']);
    expect(await store.listAnalysisKeys()).toEqual(['3|sf|fast']);
    expect(await store.getResults(['3|sf|fast', '3|sf|old'])).toHaveLength(1);
    expect(await store.getPartial('1|sf|fast')).toHaveLength(1);
    expect(await store.getPartial('2|sf|old')).toEqual([]);
  });

  it('keeps rating-model results apart from engine results', async () => {
    const maia = {
      curves: { white: [-2, -1.5, -1.8], black: null },
      moves: { white: 3, black: 0 },
    };
    await store.putRating('1', maia);
    expect((await store.getRating('1'))!.maia).toEqual(maia);
    expect(await store.getRating('2')).toBeUndefined();
  });

  it('keeps everything of version 3, and gets a place for the results', async () => {
    const old = new Dexie('test-version-3');
    old.version(3).stores({
      games: 'id, playedAt',
      pgns: 'id',
      analyses: 'key',
      ratings: 'key',
      partials: '[key+index]',
      months: 'id',
      profiles: 'username',
    });
    const { pgn, ...info } = game('1');
    const [position] = analysis('2').evals;
    await old.table('games').put(info);
    await old.table('pgns').put({ id: '1', pgn });
    await old.table('analyses').put(analysis('1'));
    await old.table('partials').put({ key: '2|sf|fast', index: 0, evaluation: position });
    const maia = { curves: { white: [-1], black: null }, moves: { white: 1, black: 0 } };
    await old.table('ratings').put({ key: `1|${MAIA_KEY}`, gameId: '1', maia, updatedAt: 1 });
    old.close();
    const upgraded = new GameStore('test-version-3');
    expect(await upgraded.getGame('1')).toEqual(game('1'));
    expect(await upgraded.getPartial('2|sf|fast')).toEqual([position]);
    expect((await upgraded.getRating('1'))!.maia).toEqual(maia);
    expect(await upgraded.listAnalysisKeys()).toEqual(['1|sf|fast']);
    const result = { key: '1|sf|fast', rules: 'a', result: {} } as ResultRecord;
    await upgraded.putResult(result);
    expect(await upgraded.getResults(['1|sf|fast', '2|sf|fast'])).toEqual([result]);
  });

  it('upgrades the first version: drops its analyses and ratings, keeps the rest', async () => {
    const maia = {
      curves: { white: [-2, -1.5, -1.8], black: null },
      moves: { white: 3, black: 0 },
    };
    const old = new Dexie('test-old');
    old.version(1).stores({ games: 'id, playedAt', pgns: 'id', analyses: 'key', months: 'id' });
    await old.table('analyses').bulkPut([
      { key: '1|sf19-lite-3|fast', gameId: '1', evals: [], maia, updatedAt: 1 },
      { key: '2|sf19-lite-3|fast', gameId: '2', evals: [], maia: null, updatedAt: 1 },
    ]);
    await old.table('months').put({ id: 'me/2026/12', complete: true, games: 1 });
    old.close();
    const upgraded = new GameStore('test-old');
    expect(await upgraded.getAnalysis('1|sf19-lite-3|fast')).toBeUndefined();
    expect(await upgraded.getRating('1')).toBeUndefined();
    expect(await upgraded.listMonths()).toHaveLength(1);
  });
});
