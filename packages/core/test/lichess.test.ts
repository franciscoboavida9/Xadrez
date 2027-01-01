import { describe, expect, it, vi } from 'vitest';
import { LichessClient } from '../src';

const lines = (...games: object[]) => new Response(games.map((g) => JSON.stringify(g)).join('\n'));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('LichessClient', () => {
  it('reads one game a line, and asks for what the app needs', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(lines({ id: 'a' }, { id: 'b' }));
    const client = new LichessClient({ fetch });
    const games = await client.games(' Some_One ', { since: 5, until: 9, max: 100 });
    expect(games.map(({ id }) => id)).toEqual(['a', 'b']);
    const [address, init] = fetch.mock.calls[0]!;
    const url = new URL(address);
    expect(url.pathname).toBe('/api/games/user/Some_One');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      since: '5',
      until: '9',
      max: '100',
      pgnInJson: 'true',
      clocks: 'true',
    });
    expect(init.headers).toEqual({ Accept: 'application/x-ndjson' });
  });

  it('gives nothing for a time without games', async () => {
    const client = new LichessClient({ fetch: vi.fn().mockResolvedValue(new Response('')) });
    expect(await client.games('me', { max: 1, daily: true })).toEqual([]);
  });

  it('tells a wrong name from a browser that Lichess takes for a robot', async () => {
    const ask = (user: Response) =>
      new LichessClient({
        fetch: vi.fn().mockResolvedValueOnce(json({}, 404)).mockResolvedValueOnce(user),
      }).games('me', { max: 1 });
    await expect(ask(json({}, 404))).rejects.toThrow('Lichess does not know this player.');
    await expect(ask(json({ id: 'me', disabled: true }))).rejects.toMatchObject({ status: 404 });
    await expect(ask(json({ id: 'me' }))).rejects.toMatchObject({ refused: true });
  });

  it('does not ask again after a 429, but does after a failure', async () => {
    const sleep = vi.fn(async () => {});
    const busy = vi.fn().mockResolvedValue(json({}, 429));
    const games = (fetch: typeof busy) =>
      new LichessClient({ fetch, sleep }).games('me', { max: 1 });
    await expect(games(busy)).rejects.toMatchObject({ refused: true });
    expect(busy).toHaveBeenCalledOnce();
    const failing = vi.fn().mockResolvedValueOnce(json({}, 502)).mockResolvedValueOnce(lines());
    expect(await games(failing)).toEqual([]);
  });

  it('asks for the flags of everybody at once', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json([{ id: 'me', profile: { flag: 'PT' } }, { id: 'you' }]));
    const client = new LichessClient({ fetch });
    const names = ['Me', 'you', 'nobody'];
    expect(await Promise.all(names.map((name) => client.country(name)))).toEqual([
      'PT',
      null,
      null,
    ]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: 'POST', body: 'me,you,nobody' });
  });
});
