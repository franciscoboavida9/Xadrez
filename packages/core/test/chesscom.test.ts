import { describe, expect, it, vi } from 'vitest';
import { ChessComClient, ChessComError } from '../src';

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe('ChessComClient', () => {
  it('lists months and drops variants', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        json({ archives: ['https://x/games/2026/12', 'https://x/games/2025/01'] }),
      )
      .mockResolvedValueOnce(
        json({
          games: [
            { rules: 'chess', pgn: 'x' },
            { rules: 'chess960', pgn: 'x' },
            { rules: 'chess' },
          ],
        }),
      );
    const client = new ChessComClient({ fetch });
    expect(await client.listMonths(' SomeOne ')).toEqual(['2025/01', '2026/12']);
    expect(fetch.mock.calls[0]).toEqual([
      'https://api.chess.com/pub/player/someone/games/archives',
      // The browser adds the ETag itself; a header of our own would be refused.
      { cache: 'no-cache', signal: expect.any(AbortSignal) },
    ]);
    expect((await client.monthGames('someone', '2026/12')).body).toHaveLength(1);
  });

  it('reads avatar and country, and knows unknown players', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        json({ avatar: 'https://img/a.png', country: 'https://api.chess.com/pub/country/PT' }),
      )
      .mockResolvedValueOnce(json({}, 404));
    const client = new ChessComClient({ fetch });
    expect(await client.profile('SomeOne')).toEqual({ avatar: 'https://img/a.png', country: 'PT' });
    expect(fetch.mock.calls[0]![0]).toBe('https://api.chess.com/pub/player/someone');
    expect(await client.profile('nobody')).toEqual({ avatar: null, country: null });
  });

  it('gives the PGN file of a month, and when an answer was made', async () => {
    const date = 'Sun, 27 Dec 2026 19:38:59';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('[Event "x"]', { headers: { expires: date } }))
      .mockResolvedValueOnce(json({ games: [] }, 200, { expires: `${date} GMT` }))
      .mockResolvedValueOnce(json({ games: [] }, 200, { expires: '0' }))
      .mockResolvedValueOnce(json({ games: [] }));
    const client = new ChessComClient({ fetch });
    const built = Date.UTC(2026, 11, 27, 19, 38, 59);
    expect(await client.monthPgn('Me', '2026/12')).toMatchObject({ body: '[Event "x"]', built });
    expect(fetch.mock.calls[0]![0]).toMatch(/\/me\/games\/2026\/12\/pgn$/);
    expect((await client.monthGames('me', '2026/12')).built).toBe(built);
    await client.monthGames('me', '2026/12');
    fetch.mockResolvedValueOnce(json({}, 429));
    expect((await client.monthGames('me', '2026/12')).built).toBeNull();
    // The list is there already, so nobody waits for a second try.
    await expect(client.monthPgn('me', '2026/12')).rejects.toMatchObject({ status: 429 });
  });

  it('knows the age of an answer without `Expires`, and of a confirmed archive', async () => {
    const modified = { 'last-modified': 'Sunday, 27-Dec-2026 19:29:09 GMT+0000' };
    const expires = 'Sun, 27 Dec 2026 21:00:00';
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ games: [] }, 200, modified))
      .mockResolvedValueOnce(json({ games: [] }, 200, { ...modified, expires }))
      .mockResolvedValueOnce(json({ games: [] }, 200, { ...modified, expires }))
      .mockResolvedValueOnce(json({}, 404));
    const client = new ChessComClient({ fetch });
    const built = Date.UTC(2026, 11, 27, 19, 29, 9);
    expect((await client.monthGames('me', '2026/12')).built).toBe(built);
    expect((await client.archive('Me', '180+2')).built).toBe(built);
    await client.archive('me', '60');
    expect(fetch.mock.calls.slice(1).map(([url]) => url.split('/player/')[1])).toEqual([
      'me/games/live/180/2',
      'me/games/live/60/0',
    ]);
    await expect(client.archive('me', '60')).rejects.toMatchObject({ status: 404 });
  });

  it('does not let a picture hold up the games', async () => {
    const sleep = vi.fn(async () => {});
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429, { 'retry-after': '30' }))
      .mockResolvedValueOnce(json({ games: [] }));
    const client = new ChessComClient({ fetch, sleep });
    const profile = client.profile('a');
    const games = client.monthGames('me', '2026/12');
    await expect(profile).rejects.toMatchObject({ status: 429 });
    await games;
    expect(sleep).not.toHaveBeenCalled();
    expect(timeout.mock.calls).toEqual([[10_000], [120_000]]);
    timeout.mockRestore();
  });

  it.each([403, 429])('asks for no more pictures after a refusal (%i)', async (status) => {
    const fetch = vi.fn(async () => json({}, status));
    const client = new ChessComClient({ fetch });
    const refused = await Promise.allSettled(['a', 'b', 'c'].map((name) => client.profile(name)));
    expect(refused.map((result) => result.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(fetch).toHaveBeenCalledTimes(1);
    // Whoever asks later decides that for themselves.
    fetch.mockResolvedValueOnce(json({}));
    await client.profile('d');
  });

  it('never runs two requests at once', async () => {
    let active = 0;
    let peak = 0;
    const fetch = vi.fn(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return json({ games: [] });
    });
    const client = new ChessComClient({ fetch });
    await Promise.all(['2026/01', '2026/02', '2026/03'].map((m) => client.monthGames('a', m)));
    expect(peak).toBe(1);
  });

  it('lets waiting games go ahead of waiting profiles', async () => {
    const order: string[] = [];
    const fetch = vi.fn(async (url: string) => {
      order.push(url.split('/player/')[1]!);
      return json({ games: [] });
    });
    const client = new ChessComClient({ fetch: fetch as unknown as typeof globalThis.fetch });
    await Promise.all([
      client.profile('a'),
      client.profile('b'),
      client.monthGames('me', '2026/01'),
    ]);
    expect(order).toEqual(['a', 'me/games/2026/01', 'b']);
  });

  it('gives up on a request that never answers, and keeps the queue moving', async () => {
    const fetch = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason)),
          ),
      )
      .mockResolvedValueOnce(json({ games: [] }));
    const client = new ChessComClient({ fetch, timeoutMs: 10 });
    const stalled = client.monthGames('a', '2026/01');
    const next = client.monthGames('a', '2026/02');
    await expect(stalled).rejects.toEqual(
      new ChessComError('chess.com did not answer in time.', 0),
    );
    expect((await next).body).toEqual([]);
  });

  it('backs off on 429 and keeps working after a failure', async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({}, 429, { 'retry-after': '3' }))
      .mockResolvedValueOnce(json({ archives: [] }))
      .mockResolvedValueOnce(json({}, 404))
      .mockResolvedValueOnce(json({ archives: [] }));
    const client = new ChessComClient({ fetch, sleep });
    expect(await client.listMonths('a')).toEqual([]);
    expect(sleep.mock.calls).toEqual([[1000], [3000]]);
    await expect(client.listMonths('nobody')).rejects.toBeInstanceOf(ChessComError);
    expect(await client.listMonths('a')).toEqual([]);
  });

  it('gives up when chess.com asks for a long wait', async () => {
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn(async () => json({}, 429, { 'retry-after': '3600' }));
    const client = new ChessComClient({ fetch, sleep });
    await expect(client.listMonths('a')).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
