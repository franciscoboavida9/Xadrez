import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../storage';
import { addPgn, loadOlder, syncRecent } from './sync';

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

const requests: string[] = [];
beforeEach(async () => {
  await store.clear();
  requests.length = 0;
  vi.useFakeTimers({ now: new Date('2026-12-13T12:00:00Z'), toFake: ['Date'] });
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url.split('/games/')[1]!);
    const months: Record<string, unknown> = {
      archives: {
        archives: ['a/games/2026/08', 'a/games/2026/10', 'a/games/2026/11', 'a/games/2026/12'],
      },
      '2026/08': { games: [raw('aug')] },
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
  it('fetches the last two months once, then only the current one', async () => {
    expect(await syncRecent('Me')).toBe(2);
    expect(requests).toEqual(['2026/12', '2026/11']);
    requests.length = 0;
    expect(await syncRecent('Me')).toBe(0);
    expect(requests).toEqual(['2026/12']);
  });

  it('fills in the months missed since the last visit', async () => {
    vi.setSystemTime(new Date('2026-10-20T12:00:00Z'));
    await syncRecent('Me');
    requests.length = 0;
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
    expect(await syncRecent('Me')).toBe(2);
    expect(requests).toEqual(['2026/12', '2026/11', '2026/10']);
  });

  it('reports a wrong name, but not a month without games', async () => {
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    expect(await syncRecent('Me')).toBe(1);
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
    await expect(syncRecent('nobody')).rejects.toThrow(/does not know/);
  });

  it('translates chess.com fields', async () => {
    await syncRecent('Me');
    expect(await store.getGame('dec')).toMatchObject({
      result: '1-0',
      ending: 'resignation',
      opening: 'Italian Game Two Knights Defense',
      timeClass: 'blitz',
    });
  });
});

describe('loadOlder', () => {
  it('goes back one month at a time until there is enough', async () => {
    await syncRecent('Me');
    requests.length = 0;
    expect(await loadOlder('Me', 1)).toBe(1);
    expect(requests).toEqual(['archives', '2026/10']);
    expect(await loadOlder('Me', 1)).toBe(1);
    expect(await loadOlder('Me', 1)).toBe(0);
  });
});

describe('addPgn', () => {
  it('gives the same game the same id', async () => {
    const id = await addPgn('[White "A"]\n\n1. e4 e5 *');
    expect(await addPgn('[White "A"]\n\n1. e4 {hi} e5 *')).toBe(id);
    expect(await addPgn('[White "B"]\n\n1. e4 e5 *')).not.toBe(id);
    expect(await store.listGames()).toHaveLength(2);
    await expect(addPgn('nonsense')).rejects.toThrow();
  });
});
