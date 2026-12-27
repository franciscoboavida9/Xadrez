import {
  ChessComError,
  parsePgn,
  timeClassOf,
  type ChessComGame,
  type GameResult,
} from '@chess-review/core';
import { store, type GameInfo, type GameRecord, type MonthRecord } from '../storage';
import { chesscom } from './client';
import { colorOf } from './games';

const ENDINGS: Record<string, string> = {
  checkmated: 'checkmate',
  resigned: 'resignation',
  timeout: 'timeout',
  abandoned: 'abandonment',
  agreed: 'agreement',
  repetition: 'repetition',
  stalemate: 'stalemate',
  insufficient: 'insufficient material',
  '50move': '50-move rule',
  timevsinsufficient: 'timeout vs insufficient material',
};

/** "https://www.chess.com/openings/Italian-Game-Two-Knights-4.d3" to "Italian Game Two Knights". */
function openingFromUrl(url: string | undefined): string | null {
  const slug = url?.split('/openings/')[1];
  if (!slug) return null;
  return decodeURIComponent(slug)
    .replace(/[-.]*\d+\..*$/, '')
    .replaceAll('-', ' ')
    .trim();
}

export function fromChessCom(game: ChessComGame): GameRecord {
  let result: GameResult = '1/2-1/2';
  if (game.white.result === 'win') result = '1-0';
  else if (game.black.result === 'win') result = '0-1';
  // Cancelled by chess.com, often after many moves. Nobody won, and it is no draw either.
  else if (game.white.result === 'aborted') result = '*';
  // In a draw both players have the same reason.
  const loser = result === '1-0' ? game.black : game.white;
  return {
    id: game.uuid,
    source: 'chesscom',
    url: game.url,
    pgn: game.pgn!,
    playedAt: game.end_time * 1000,
    white: { name: game.white.username, rating: game.white.rating },
    black: { name: game.black.username, rating: game.black.rating },
    result,
    ending: ENDINGS[loser.result] ?? null,
    timeClass: game.time_class,
    timeControl: game.time_control,
    chesscomAccuracy: game.accuracies ?? null,
    opening: openingFromUrl(game.eco),
    updatedAt: Date.now(),
  };
}

/** "Me won on time" to "timeout", in the words of `ENDINGS`. */
function endingOf(termination: string | undefined): string | null {
  const how = / (?:by|on|- game) (.+)$/.exec(termination ?? '')?.[1];
  if (how === 'time') return 'timeout';
  if (how === 'abandoned') return 'abandonment';
  return Object.values(ENDINGS).find((ending) => ending === how) ?? null;
}

/**
 * The standard games of a month's PGN file, the same as `fromChessCom` makes of the list. Only the
 * headers are read, because a month can have hundreds of games.
 */
export function fromMonthPgn(file: string): GameRecord[] {
  return file.split(/^(?=\[Event )/m).flatMap((pgn) => {
    const tags = Object.fromEntries(
      [...pgn.matchAll(/^\[(\w+) "(.*)"\]/gm)].map(([, name, value]) => [name, value]),
    ) as Partial<Record<string, string>>;
    // The same as `uuid` in the list. Very few have a number instead, and wait for the list.
    const id = tags['Link']?.split('/').pop();
    const playedAt = Date.parse(`${tags['EndDate']?.replaceAll('.', '-')}T${tags['EndTime']}Z`);
    if (!id || /^\d+$/.test(id) || !playedAt || tags['Variant'] || !hasMoves(pgn)) return [];
    const player = (color: 'White' | 'Black') => ({
      name: tags[color] ?? 'Unknown',
      rating: Number(tags[`${color}Elo`]) || null,
    });
    const timeControl = tags['TimeControl'] ?? null;
    return {
      id,
      source: 'chesscom',
      url: tags['Link']!,
      pgn: pgn.trim(),
      playedAt,
      white: player('White'),
      black: player('Black'),
      result: (tags['Result'] ?? '*') as GameResult,
      ending: endingOf(tags['Termination']),
      timeClass: timeClassOf(timeControl),
      timeControl,
      chesscomAccuracy: null,
      opening: openingFromUrl(tags['ECOUrl']),
      updatedAt: Date.now(),
    };
  });
}

/** Some games end before the first move. */
const hasMoves = (pgn: string) => /\b1\. /.test(pgn);

/** "yyyy/mm" of a date, in UTC like chess.com's archives. */
const monthOf = (time: number): string =>
  new Date(time).toISOString().slice(0, 7).replace('-', '/');
/** `count` months later, or earlier when negative. */
const shiftMonth = (month: string, count: number): string =>
  monthOf(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + count));

/** When a "yyyy/mm" month starts, in milliseconds. */
export const startOfMonth = (month: string): number =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1);

/** The player's saved chess.com games since a time in milliseconds, newest first. */
export async function gamesSince(username: string, since: number): Promise<GameInfo[]> {
  const games = await store.listGames(since);
  return games.filter((game) => game.source === 'chesscom' && colorOf(game, username));
}

/** How long chess.com repeats an answer: it was old after 29.5 minutes, and new after 30.3. */
const HOLD = 31 * 60_000;
const isHeld = (built = 0) => Date.now() - built < HOLD;
/** When an answer was made. One that does not say, or cannot be right, may be old: 0. */
const builtAt = (built: number | null, before = 0): number => {
  if (built !== null && Math.abs(Date.now() - built) < HOLD) return built;
  // chess.com still repeats the one from before.
  return isHeld(before) ? before : 0;
};

/** Saves the games of one month. Returns how many were new. */
async function fetchMonth(user: string, month: string, saved?: MonthRecord): Promise<number> {
  const { body, built } = await chesscom.monthGames(user, month).catch(async (error: unknown) => {
    if (!(error instanceof ChessComError) || error.status !== 404) throw error;
    // Either a month without games or a wrong name. This throws if it is the name.
    await chesscom.listMonths(user);
    return { body: [], built: builtAt(null, saved?.listBuilt) || Date.now() };
  });
  const games = body.filter((g) => hasMoves(g.pgn!)).map(fromChessCom);
  const added = await store.addGames(games);
  // chess.com publishes with a delay, so a month stays open for a few days after it ends.
  const closed = Date.parse(`${shiftMonth(month, 1).replace('/', '-')}-04`) < Date.now();
  await store.putMonth({
    ...saved,
    id: `${user}/${month}`,
    complete: closed,
    // The PGN file may have had more.
    games: Math.max(games.length, saved?.games ?? 0),
    listBuilt: builtAt(built, saved?.listBuilt),
  });
  return added;
}

const userOf = (username: string) => username.trim().toLowerCase();

/** The saved months of one player, by "yyyy/mm". */
async function savedMonths(user: string): Promise<Map<string, MonthRecord>> {
  const records = (await store.listMonths()).filter((m) => m.id.startsWith(`${user}/`));
  return new Map(records.map((m) => [m.id.slice(user.length + 1), m]));
}

/**
 * Brings the saved games up to date. Usually that is one request, for the current month; months
 * missed since the last visit are filled in too. Returns the number of new games.
 */
export async function syncRecent(username: string): Promise<number> {
  const user = userOf(username);
  const saved = await savedMonths(user);
  const current = monthOf(Date.now());
  const oldest = [...saved.keys(), current].sort()[0]!;
  let added = 0;
  for (let month = current; month >= oldest; month = shiftMonth(month, -1))
    if (!saved.get(month)?.complete) added += await fetchMonth(user, month, saved.get(month));
  return added;
}

/** The time control the user is most likely to have played again: that of the newest live game. */
async function lastTimeControl(username: string, since: number): Promise<string | null> {
  const live = (await gamesSince(username, since)).find((game) => game.timeClass !== 'daily');
  return live?.timeControl ?? null;
}

/**
 * Looks for games that a list from before `since` cannot have. chess.com makes a list when somebody
 * asks for it, and repeats it for half an hour. The PGN file of the same month is held apart, and so is
 * the archive of a time control, so they may be newer. Asking for one holds it too: ask only when
 * there may be a new game, and only until one is new enough.
 *
 * Returns the number of new games. If one may still be missing, `again` is when an answer will be newer.
 */
export async function syncLate(
  username: string,
  since: number,
): Promise<{ added: number; again: number | null }> {
  const user = userOf(username);
  const open = [...(await savedMonths(user))].filter(([, month]) => !month.complete);
  let added = 0;
  let again = Infinity;
  for (const [name, month] of open.sort().reverse()) {
    if (month.listBuilt === undefined || month.listBuilt >= since) continue;
    let { pgnBuilt } = month;
    let found = 0;
    let newest = 0;
    if (!isHeld(pgnBuilt)) {
      // The list came, so this is no failed sync. A month without games has no file.
      const file = await chesscom.monthPgn(user, name).catch(() => null);
      if (file) {
        const games = fromMonthPgn(file.body);
        found = await store.addGames(games);
        newest = builtAt(file.built);
        month.games = Math.max(games.length, month.games);
      }
      // Also after a failure, so chess.com is not asked over and over.
      pgnBuilt = newest || Date.now();
      await store.putMonth({ ...month, pgnBuilt });
    }
    const control = newest < since ? await lastTimeControl(username, startOfMonth(name)) : null;
    if (control && !isHeld(month.archives?.[control])) {
      const archives = { ...month.archives, [control]: Date.now() };
      await store.putMonth({ ...month, pgnBuilt, archives });
      const archive = await chesscom.archive(user, control).catch(() => null);
      if (archive) {
        const recent = archive.body.filter((g) => g.end_time * 1000 >= startOfMonth(name));
        found += await store.addGames(fromMonthPgn(recent.map((g) => g.pgn).join('\n\n')));
        newest = builtAt(archive.built);
      }
    }
    added += found;
    if (found && newest >= since) continue;
    again = Math.min(again, (month.listBuilt || Infinity) + HOLD, pgnBuilt! + HOLD);
  }
  return { added, again: again === Infinity ? null : again };
}

/** The newest saved month with games, at or before `last`. No network. */
export async function savedMonth(
  username: string,
  last = monthOf(Date.now()),
): Promise<string | null> {
  const months = [...(await savedMonths(userOf(username)))];
  return (
    months
      .filter(([month, { games }]) => month <= last && games > 0)
      .map(([month]) => month)
      .sort()
      .at(-1) ?? null
  );
}

/**
 * The next month with games before `month`, or the newest one of all without it. Fetched from
 * chess.com if it is not saved yet. Null if there is nothing older.
 */
export async function olderMonth(username: string, month: string | null): Promise<string | null> {
  const user = userOf(username);
  const last = month ? shiftMonth(month, -1) : monthOf(Date.now());
  const found = await savedMonth(user, last);
  if (found) return found;
  const saved = await savedMonths(user);
  for (const older of (await chesscom.listMonths(user)).reverse()) {
    if (older > last || saved.has(older)) continue;
    await fetchMonth(user, older);
    if ((await savedMonth(user, older)) === older) return older;
  }
  return null;
}

/**
 * The id of a game from the text that chess.com's Share button gives, "… A vs B - https://…/123".
 * It is looked up in the list of the opponent, which chess.com holds apart from the user's own. Only
 * finished games are in there. Null if it is not found.
 */
export async function findShared(text: string, username: string): Promise<string | null> {
  const [, white, black, number] = /([\w-]+) \S+ ([\w-]+) - \S+\/(\d+)/.exec(text) ?? [];
  if (!white || !black) return null;
  const isIt = ({ url }: { url: string | null }) => Boolean(url?.endsWith(`/${number}`));
  const saved = (await store.listGames(0)).find(isIt);
  if (saved) return saved.id;
  const opponent = userOf(white) === userOf(username) ? black : white;
  // Around midnight it can be in the month before.
  const months = new Set([Date.now(), Date.now() - 24 * 3_600_000].map(monthOf));
  for (const month of months) {
    const list = await chesscom.monthGames(opponent, month).catch(() => null);
    const game = list?.body.find(isIt);
    if (!game) continue;
    await store.addGames([fromChessCom(game)]);
    return game.uuid;
  }
  return null;
}

/** Saves a pasted PGN and returns its game id. Pasting the same game twice gives the same id. */
export async function addPgn(pgn: string): Promise<string> {
  const game = parsePgn(pgn);
  // Help with a running game is cheating, and can cost the user their account.
  if (game.result === '*' && /chess\.com/i.test(game.headers['Site'] ?? ''))
    throw new Error('This game is not finished.');
  const key = JSON.stringify([
    game.initialFen,
    game.moves.map((m) => m.uci),
    game.white.name,
    game.black.name,
    game.date,
  ]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const id = `pgn-${[...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  await store.addGames([
    {
      id,
      source: 'pgn',
      url: game.headers['Link'] ?? null,
      pgn: pgn.trim(),
      // Some databases write an unknown date as 0000.00.00, which is no date at all.
      playedAt: Date.parse(game.date ?? '') || Date.now(),
      white: game.white,
      black: game.black,
      result: game.result,
      ending: null,
      timeClass: game.timeClass,
      timeControl: game.timeControl,
      chesscomAccuracy: null,
      opening: openingFromUrl(game.headers['ECOUrl']),
      updatedAt: Date.now(),
    },
  ]);
  return id;
}
