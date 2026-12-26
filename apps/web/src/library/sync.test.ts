import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const raw = (uuid: string, change = {}) => ({
  uuid,
  url: `https://www.chess.com/game/live/${uuid}`,
  pgn: '[White "Me"]\n\n1. e4 e5 *',
  time_control: '300',
  time_class: 'blitz',
  end_time: 1_790_000_000,
  rated: true,
  rules: 'chess',
  eco: 'https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3',
  white: { username: 'Me', rating: 900, result: 'win' },
  black: { username: 'You', rating: 910, result: 'resigned' },
  ...change,
});

const aborted = { username: 'Me', rating: 900, result: 'aborted' };

const requests: string[] = [];
let store: (typeof import('../storage'))['store'];
let sync: typeof import('./sync');
beforeEach(async () => {
  // An empty browser every time.
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules();
  const { default: Dexie } = await import('dexie');
  Dexie.dependencies.indexedDB = indexedDB;
  ({ store } = await import('../storage'));
  sync = await import('./sync');
  requests.length = 0;
  vi.useFakeTimers({ now: new Date('2026-12-13T12:00:00Z'), toFake: ['Date'] });
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url.split('/games/')[1]!);
    const months: Record<string, unknown> = {
      archives: {
        archives: ['a/games/2026/08', 'a/games/2026/10', 'a/games/2026/11', 'a/games/2026/12'],
      },
      '2026/08': { games: [raw('aug'), raw('aborted', { white: aborted, black: aborted })] },
      '2026/09': { games: [] },
      '2026/10': { games: [raw('oct')] },
      '2026/11': { games: [raw('nov'), raw('variant', { rules: 'chess960' })] },
      '2026/12': { games: [raw('dec'), raw('empty', { pgn: '[White "Me"]\n\n 0-1' })] },
    };
    const body = months[requests.at(-1)!];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('syncRecent', () => {
  it('fetches only the current month', async () => {
    expect(await sync.syncRecent('Me')).toBe(1);
    expect(await sync.syncRecent('Me')).toBe(0);
    expect(requests).toEqual(['2026/12', '2026/12']);
  });

  it('fills in the months missed since the last visit', async () => {
    vi.setSystemTime(new Date('2026-10-20T12:00:00Z'));
    await sync.syncRecent('Me');
    requests.length = 0;
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
    expect(await sync.syncRecent('Me')).toBe(2);
    expect(requests).toEqual(['2026/12', '2026/11', '2026/10']);
  });

  it('asks again for the last month until the 4th, and then never', async () => {
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    await sync.syncRecent('Me');
    const asked = async (now: string) => {
      requests.length = 0;
      vi.setSystemTime(new Date(now));
      await sync.syncRecent('Me');
      return [...requests];
    };
    expect(await asked('2026-12-03T12:00:00Z')).toEqual(['2026/12', '2026/11']);
    expect(await asked('2026-12-05T12:00:00Z')).toEqual(['2026/12', '2026/11']);
    expect(await asked('2026-12-06T12:00:00Z')).toEqual(['2026/12']);
  });

  it('lists only the games of this player', async () => {
    await sync.syncRecent('Me');
    await sync.addPgn('[White "Me"]\n\n1. e4 e5 *');
    expect((await sync.gamesSince('me', 0)).map(({ id }) => id)).toEqual(['dec']);
    expect(await sync.gamesSince('other', 0)).toEqual([]);
  });

  it('reports a wrong name, but not a month without games', async () => {
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    expect(await sync.syncRecent('Me')).toBe(0);
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
    await expect(sync.syncRecent('nobody')).rejects.toThrow(/does not know/);
  });

  it('translates chess.com fields', async () => {
    await sync.syncRecent('Me');
    expect(await store.getGame('dec')).toMatchObject({
      result: '1-0',
      ending: 'resignation',
      opening: 'Italian Game Two Knights Defense',
      timeClass: 'blitz',
    });
  });

  it('gives a game that chess.com aborted no result', async () => {
    vi.setSystemTime(new Date('2026-08-20T12:00:00Z'));
    await sync.syncRecent('Me');
    expect(await store.getGame('aborted')).toMatchObject({ result: '*', ending: null });
  });
});

describe('olderMonth', () => {
  it('goes back one month with games at a time', async () => {
    await sync.syncRecent('Me');
    requests.length = 0;
    expect(await sync.olderMonth('Me', null)).toBe('2026/12');
    expect(requests).toEqual([]);
    expect(await sync.olderMonth('Me', '2026/12')).toBe('2026/11');
    expect(await sync.olderMonth('Me', '2026/11')).toBe('2026/10');
    expect(await sync.olderMonth('Me', '2026/10')).toBe('2026/08');
    expect(await sync.olderMonth('Me', '2026/08')).toBeNull();
    expect(requests.filter((r) => r !== 'archives')).toEqual(['2026/11', '2026/10', '2026/08']);
  });

  it('uses saved months without asking chess.com again', async () => {
    await sync.syncRecent('Me');
    await sync.olderMonth('Me', '2026/12');
    requests.length = 0;
    expect(await sync.olderMonth('Me', '2026/12')).toBe('2026/11');
    expect(requests).toEqual([]);
  });

  it('starts at the last month with games when the new month is still empty', async () => {
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    await sync.syncRecent('Me');
    expect(await sync.savedMonth('Me')).toBeNull();
    expect(await sync.olderMonth('Me', null)).toBe('2026/12');
  });
});

describe('addPgn', () => {
  it('gives the same game the same id', async () => {
    const id = await sync.addPgn('[White "A"]\n\n1. e4 e5 *');
    expect(await sync.addPgn('[White "A"]\n\n1. e4 {hi} e5 *')).toBe(id);
    expect(await sync.addPgn('[White "B"]\n\n1. e4 e5 *')).not.toBe(id);
    expect(await store.listGames(0)).toHaveLength(2);
    await expect(sync.addPgn('nonsense')).rejects.toThrow();
  });

  it('keeps the date of the game', async () => {
    const id = await sync.addPgn('[Date "2024.05.06"]\n\n1. e4 e5 *');
    expect(new Date((await store.getGame(id))!.playedAt).getUTCFullYear()).toBe(2024);
  });

  it('takes an impossible date for an unknown one', async () => {
    const id = await sync.addPgn('[Date "0000.00.00"]\n\n1. e4 e5 *');
    expect((await store.getGame(id))!.playedAt).toBe(Date.now());
  });
});
