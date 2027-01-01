import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import type { LichessGame } from '@chess-review/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const at = (date: string) => Date.parse(`${date}Z`);
const raw = (id: string, date: string, change: Partial<LichessGame> = {}): LichessGame => ({
  id,
  variant: 'standard',
  speed: 'blitz',
  status: 'resign',
  createdAt: at(date),
  lastMoveAt: at(date) + 60_000,
  players: {
    white: { user: { name: 'Me' }, rating: 1500 },
    black: { user: { name: 'You' }, rating: 1510 },
  },
  winner: 'white',
  opening: { name: 'Ruy Lopez: Berlin Defense' },
  clock: { initial: 180, increment: 2 },
  pgn: '[White "Me"]\n\n1. e4 e5 1-0\n\n\n',
  ...change,
});

/** What Lichess has. */
let games: LichessGame[];
let requests: URLSearchParams[];
let store: (typeof import('../storage'))['store'];
let sync: typeof import('./sync');
let fromLichess: (typeof import('./lichess'))['fromLichess'];
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules();
  const { default: Dexie } = await import('dexie');
  Dexie.dependencies.indexedDB = indexedDB;
  ({ store } = await import('../storage'));
  ({ fromLichess } = await import('./lichess'));
  sync = await import('./sync');
  requests = [];
  games = [
    raw('dec', '2026-12-10T10:00'),
    raw('sep', '2026-09-10T10:00'),
    raw('may', '2026-05-10T10:00'),
  ];
  vi.useFakeTimers({ now: at('2026-12-13T12:00'), toFake: ['Date'] });
  vi.stubGlobal('fetch', async (url: string) => {
    const query = new URL(url).searchParams;
    requests.push(query);
    const daily = query.get('perfType') === 'correspondence';
    const found = games
      .filter((g) => g.createdAt >= Number(query.get('since') ?? 0))
      .filter((g) => g.createdAt <= Number(query.get('until') ?? Infinity))
      .filter((g) => !daily || g.speed === 'correspondence')
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, Number(query.get('max')));
    return new Response(found.map((g) => JSON.stringify(g)).join('\n'));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const ME = 'lichess:Me';
const ids = async (player = ME) => (await sync.gamesSince(player, 0)).map(({ id }) => id);

describe('fromLichess', () => {
  it('translates a game', () => {
    expect(fromLichess(raw('x', '2026-12-10T10:00'))).toMatchObject({
      id: 'lichess-x',
      source: 'lichess',
      url: 'https://lichess.org/x',
      playedAt: at('2026-12-10T10:01'),
      white: { name: 'Me', rating: 1500 },
      result: '1-0',
      ending: 'resignation',
      timeClass: 'blitz',
      timeControl: '180+2',
      opening: 'Ruy Lopez: Berlin Defense',
    });
  });

  it.each([
    ['ultraBullet', { clock: { initial: 15, increment: 0 } }, 'bullet', '15'],
    ['classical', { clock: { initial: 1800, increment: 20 } }, 'rapid', '1800+20'],
    ['correspondence', { clock: undefined, daysPerTurn: 3 }, 'daily', '1/259200'],
    ['correspondence', { clock: undefined }, 'daily', null],
  ])('puts %s where it belongs', (speed, change, timeClass, timeControl) =>
    expect(fromLichess(raw('x', '2026-12-10T10:00', { speed, ...change }))).toMatchObject({
      timeClass,
      timeControl,
    }),
  );

  it.each([
    ['draw', undefined, '1/2-1/2', null],
    ['stalemate', undefined, '1/2-1/2', 'stalemate'],
    ['outoftime', undefined, '1/2-1/2', 'timeout'],
    ['outoftime', 'black', '0-1', 'timeout'],
    ['aborted', undefined, '*', null],
  ] as const)('%s, won by %s, is %s', (status, winner, result, ending) =>
    expect(fromLichess(raw('x', '2026-12-10T10:00', { status, winner }))).toMatchObject({
      result,
      ending,
    }),
  );

  it('names the computer, and who has no account, but not as a player with a page', async () => {
    const { playerIn } = await import('./sites');
    const players = { white: { user: { name: 'Me' } }, black: { aiLevel: 3 } };
    const game = fromLichess(raw('x', '2026-12-10T10:00', { players }))!;
    expect(game.black).toEqual({ name: 'Stockfish level 3', rating: null });
    expect([playerIn(game, 'white'), playerIn(game, 'black')]).toEqual([ME, null]);
    const unknown = fromLichess(
      raw('x', '2026-12-10T10:00', { players: { ...players, black: {} } }),
    )!;
    expect(playerIn(unknown, 'black')).toBeNull();
  });

  it('leaves out variants, games without moves and running ones', () => {
    for (const change of [
      { variant: 'fromPosition' },
      { pgn: '[White "Me"]\n\n 0-1' },
      { status: 'started' },
    ])
      expect(fromLichess(raw('x', '2026-12-10T10:00', change))).toBeNull();
  });
});

describe('the games of a Lichess player', () => {
  it('come month by month, over months without any', async () => {
    expect(await sync.syncRecent(ME)).toBe(1);
    expect(await ids()).toEqual(['lichess-dec']);
    expect(await sync.olderMonth(ME, null)).toBe('2026/12');
    expect(await sync.olderMonth(ME, '2026/12')).toBe('2026/09');
    expect(await sync.olderMonth(ME, '2026/09')).toBe('2026/05');
    expect(await sync.olderMonth(ME, '2026/05')).toBeNull();
    expect(await ids()).toEqual(['lichess-dec', 'lichess-sep', 'lichess-may']);
    requests = [];
    // The months in between are not asked for.
    expect(await sync.syncRecent(ME)).toBe(0);
    expect(requests).toHaveLength(2);
  });

  it('start at the newest month with games', async () => {
    games.shift();
    expect(await sync.syncRecent(ME)).toBe(0);
    const shown = vi.fn();
    expect(await sync.olderMonth(ME, null, () => true, shown)).toBe('2026/09');
    expect(shown).toHaveBeenCalledWith('2026/09');
  });

  it('are only asked for from shortly before the last sync', async () => {
    await sync.syncRecent(ME);
    vi.setSystemTime(at('2026-12-20T12:00'));
    games.push(raw('new', '2026-12-20T11:00'), raw('long', '2026-12-13T11:00'));
    requests = [];
    expect(await sync.syncRecent(ME)).toBe(2);
    expect(Number(requests[0]!.get('since'))).toBe(at('2026-12-13T00:00'));
  });

  it('come in parts, which show at once, and stop when nobody waits', async () => {
    const day = at('2026-12-01T00:00');
    games = Array.from({ length: 250 }, (_, i) => ({
      ...raw(`g${i}`, '2026-12-01T00:00'),
      createdAt: day + i * 60_000,
      lastMoveAt: day + i * 60_000,
    }));
    const shown = vi.fn();
    expect(await sync.syncRecent(ME, () => shown.mock.calls.length < 1, shown)).toBe(100);
    expect(shown).toHaveBeenCalledWith('2026/12');
    expect(await sync.syncRecent(ME)).toBe(150);
    expect(await ids()).toHaveLength(250);
  });

  it('have the daily ones that ended now and began long ago', async () => {
    const daily = { speed: 'correspondence', clock: undefined, daysPerTurn: 3 };
    games.push(
      raw('ended', '2026-10-01T10:00', { ...daily, lastMoveAt: at('2026-12-12T10:00') }),
      raw('old', '2026-10-02T10:00', { ...daily, lastMoveAt: at('2026-10-20T10:00') }),
    );
    await sync.syncRecent(ME);
    expect(await ids()).toEqual(['lichess-ended', 'lichess-dec']);
  });

  it('are found again on the page of the opponent', async () => {
    await sync.syncRecent(ME);
    await sync.syncRecent('lichess:you');
    expect(await sync.savedMonth('lichess:you')).toBe('2026/12');
  });

  it('are not those of the same name on chess.com', async () => {
    await sync.syncRecent(ME);
    await store.addGames([
      { ...fromLichess(raw('x', '2026-12-10T10:00'))!, id: 'x', source: 'chesscom' },
    ]);
    expect(await ids()).toEqual(['lichess-dec']);
    expect(await ids('me')).toEqual(['x']);
    expect(await sync.savedMonth('me')).toBeNull();
  });
});
