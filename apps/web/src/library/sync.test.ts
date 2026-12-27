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

/** One game of a month's PGN file. */
const inFile = (id: string, tags = '', moves = '1. e4 e5 1-0') => `[Event "Live Chess"]
[Site "Chess.com"]
[White "Me"]
[Black "You"]
[Result "1-0"]
[ECOUrl "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3"]
[WhiteElo "900"]
[BlackElo "910"]
[TimeControl "300"]
[Termination "Me won by resignation"]
${tags}[EndDate "2026.12.13"]
[EndTime "12:05:00"]
[Link "https://www.chess.com/game/live/${id}"]

${moves}

`;

describe('syncLate', () => {
  const MINUTE = 60_000;
  /** What chess.com has, and what it repeats for 30 minutes from the first time it is asked. */
  let list: object[];
  let file: string;
  let archive: object[];
  let held: Map<string, { at: number; body: string }>;
  let dated: boolean;
  const wait = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MINUTE);
  /** A game ends: chess.com has it, but goes on repeating what it said before. */
  const play = (id: string) => {
    list = [...list, raw(id)];
    file = inFile(id) + file;
    archive = [...archive, { pgn: inFile(id), end_time: Date.now() / 1000 }];
  };
  /** What the app does when the user comes back after a while. */
  const comeBack = async () => {
    const since = Date.now();
    return (await sync.syncRecent('Me')) + (await sync.syncLate('Me', since)).added;
  };
  const ids = async () => (await sync.gamesSince('me', 0)).map(({ id }) => id).sort();
  beforeEach(() => {
    list = [raw('old')];
    file = inFile('old');
    // With a game of another month.
    archive = [{ pgn: inFile('ancient'), end_time: 1_700_000_000 }];
    held = new Map();
    dated = true;
    vi.stubGlobal('fetch', async (url: string) => {
      const path = url.split('/games/')[1]!;
      requests.push(path);
      if (!/^(2026\/12|live)/.test(path)) return new Response('{"archives":[]}', { status: 200 });
      let answer = held.get(path);
      if (!answer || Date.now() - answer.at >= 30 * MINUTE) {
        answer = {
          at: Date.now(),
          body: path.endsWith('pgn')
            ? file
            : JSON.stringify({ games: path.startsWith('live') ? archive : list }),
        };
        held.set(path, answer);
      }
      const expires = new Date(answer.at + 5000).toUTCString().replace(' GMT', '');
      // "Sun, 13 Dec 2026 12:00:00 GMT" the way chess.com writes it here.
      const [day, date, month, year, time] = new Date(answer.at).toUTCString().split(/,? /);
      const modified = { 'last-modified': `${day}day, ${date}-${month}-${year} ${time} GMT+0000` };
      return new Response(answer.body, { headers: dated ? { expires, ...modified } : {} });
    });
  });

  it.each([true, false])('finds a game that the list lacks, once (dated: %s)', async (header) => {
    dated = header;
    await sync.syncRecent('Me');
    wait(10);
    play('new');
    expect(await comeBack()).toBe(1);
    expect(await ids()).toEqual(['new', 'old']);
    wait(25);
    expect(await sync.syncRecent('Me')).toBe(0);
    expect(await ids()).toEqual(['new', 'old']);
    // Nothing about it was worked out differently.
    const { url: _url, updatedAt: _updated, ...late } = (await store.getGame('new'))!;
    expect(late).toEqual({
      ...sync.fromChessCom(raw('new') as never),
      pgn: late.pgn,
      playedAt: Date.parse('2026-12-13T12:05:00Z'),
      url: undefined,
      updatedAt: undefined,
    });
  });

  it('finds it too when the list brings an older one', async () => {
    held.set('2026/12', { at: Date.now() - 5 * MINUTE, body: JSON.stringify({ games: list }) });
    play('new');
    expect(await comeBack()).toBe(2);
  });

  it('does not ask for the file when the list is new enough', async () => {
    expect(await comeBack()).toBe(1);
    // Back from a review, in the same visit.
    const since = Date.now();
    wait(10);
    await sync.syncRecent('Me');
    expect(await sync.syncLate('Me', since)).toEqual({ added: 0, again: null });
    expect(requests).toEqual(['2026/12', '2026/12']);
  });

  it('finds the next one in the archive of its time control', async () => {
    await sync.syncRecent('Me');
    wait(3);
    play('one');
    expect(await comeBack()).toBe(1);
    expect(requests).not.toContain('live/300/0');
    wait(3);
    play('two');
    requests.length = 0;
    expect(await comeBack()).toBe(1);
    expect(requests).toEqual(['2026/12', 'live/300/0']);
    expect(await ids()).toEqual(['old', 'one', 'two']);
    // Now all three are old, so the next one waits, without asking for more than the list.
    wait(3);
    play('three');
    requests.length = 0;
    expect(await comeBack()).toBe(0);
    expect(requests).toEqual(['2026/12']);
  });

  it('takes an answer that does not say its age for an old one', async () => {
    dated = false;
    held.set('2026/12', { at: Date.now() - 5 * MINUTE, body: JSON.stringify({ games: list }) });
    play('new');
    // The page was just opened: the list looks new, but is not.
    const since = Date.now();
    expect(await sync.syncRecent('Me')).toBe(1);
    const { added, again } = await sync.syncLate('Me', since);
    expect(added).toBe(1);
    // Nor over and over.
    expect(again).toBe(Date.now() + 31 * MINUTE);
    requests.length = 0;
    wait(5);
    await comeBack();
    expect(requests).toEqual(['2026/12']);
  });

  it('does not ask for a held file, and says when to look again', async () => {
    held.set('live/300/0', { at: Date.now(), body: '{"games":[]}' });
    const first = Date.now() + 5000;
    await sync.syncRecent('Me');
    wait(10);
    play('one');
    expect(await comeBack()).toBe(1);
    wait(10);
    play('two');
    requests.length = 0;
    await sync.syncRecent('Me');
    expect(await sync.syncLate('Me', Date.now())).toEqual({
      added: 0,
      again: first + 31 * MINUTE,
    });
    expect(requests).toEqual(['2026/12', 'live/300/0']);
    vi.setSystemTime(first + 31 * MINUTE);
    expect(await comeBack()).toBe(1);
    expect(await ids()).toEqual(['old', 'one', 'two']);
  });

  it('looks again when the file was old too', async () => {
    await sync.syncRecent('Me');
    wait(5);
    play('one');
    // Another device asked for it.
    const other = Date.now();
    held.set('2026/12/pgn', { at: other, body: file });
    held.set('live/300/0', { at: other, body: '{"games":[]}' });
    wait(10);
    play('two');
    const since = Date.now();
    await sync.syncRecent('Me');
    const { added, again } = await sync.syncLate('Me', since);
    expect(added).toBe(1);
    expect(again).toBe(other - 5 * MINUTE + 5000 + 31 * MINUTE);
  });

  it('looks in both months when one has just ended', async () => {
    vi.setSystemTime(new Date('2027-01-01T00:30:00Z'));
    const months: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const [, month, pgn] = /games\/([\d/]{7})(\/pgn)?/.exec(url)!;
      if (pgn) months.push(month!);
      const expires = new Date(Date.now() + 5000).toUTCString();
      return new Response(pgn ? inFile(`in ${month!.slice(5)}`) : '{"games":[]}', {
        headers: { expires },
      });
    });
    for (const id of ['me/2026/12', 'me/2027/01'])
      await store.putMonth({ id, complete: false, games: 0, listBuilt: Date.now() - MINUTE });
    expect(await sync.syncLate('Me', Date.now())).toEqual({ added: 2, again: null });
    expect(months).toEqual(['2027/01', '2026/12']);
  });

  it('keeps the number of games when an old list has fewer', async () => {
    list = [];
    file = '';
    await sync.syncRecent('Me');
    wait(5);
    play('new');
    await comeBack();
    await sync.syncRecent('Me');
    expect(await sync.savedMonth('Me')).toBe('2026/12');
  });

  it('is no failure when there is no file', async () => {
    await sync.syncRecent('Me');
    wait(5);
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect((await sync.syncLate('Me', Date.now())).added).toBe(0);
    const again = vi.fn();
    vi.stubGlobal('fetch', again);
    await sync.syncLate('Me', Date.now());
    expect(again).not.toHaveBeenCalled();
  });

  it('leaves out variants and games without moves, like the list', () => {
    const games = sync.fromMonthPgn(
      inFile('variant', '[Variant "Chess960"]\n') +
        inFile('empty', '', ' 0-1') +
        inFile('188645861242') +
        inFile('good'),
    );
    expect(games.map(({ id }) => id)).toEqual(['good']);
    expect(sync.fromMonthPgn('')).toEqual([]);
  });

  it.each([
    ['Me won by checkmate', 'checkmate'],
    ['Me won on time', 'timeout'],
    ['Me won - game abandoned', 'abandonment'],
    ['Game drawn by timeout vs insufficient material', 'timeout vs insufficient material'],
    ['Game drawn by 50-move rule', '50-move rule'],
    ['Something new', null],
  ])('reads the ending from "%s"', (termination, ending) => {
    const pgn = inFile('a').replace('Me won by resignation', termination);
    expect(sync.fromMonthPgn(pgn)[0]!.ending).toBe(ending);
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

describe('findShared', () => {
  const TEXT = 'Check out this #chess game: You-1 vs Me - https://www.chess.com/game/live/191';
  const url = 'https://www.chess.com/game/live/191';
  const answer = (games: object[]) =>
    vi.stubGlobal('fetch', async (asked: string) => {
      requests.push(asked.split('/player/')[1]!);
      return new Response(JSON.stringify({ games }));
    });

  it('finds the game in the list of the opponent, once', async () => {
    answer([raw('other', { url: `${url}0` }), raw('it', { url })]);
    expect(await sync.findShared(TEXT, 'me')).toBe('it');
    expect(await sync.findShared(TEXT, 'me')).toBe('it');
    expect(requests).toEqual(['you-1/games/2026/12']);
    expect(await store.getGame('it')).toMatchObject({ url, ending: 'resignation' });
    expect(await store.listGames(0)).toHaveLength(1);
  });

  it('finds nothing when the game is not finished, or the text is another', async () => {
    answer([]);
    expect(await sync.findShared(TEXT, 'Me')).toBeNull();
    requests.length = 0;
    expect(await sync.findShared('hello', 'Me')).toBeNull();
    expect(requests).toEqual([]);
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

  it('refuses a chess.com game that is still going on', async () => {
    const pgn = '[Site "Chess.com"]\n[Result "*"]\n\n1. e4 e5 *';
    await expect(sync.addPgn(pgn)).rejects.toThrow('not finished');
    await sync.addPgn(pgn.replaceAll('*', '1-0'));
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
