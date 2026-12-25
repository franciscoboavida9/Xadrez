import { ChessComError, parsePgn, type ChessComGame, type GameResult } from '@chess-review/core';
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
    rated: game.rated,
    chesscomAccuracy: game.accuracies ?? null,
    opening: openingFromUrl(game.eco),
    updatedAt: Date.now(),
  };
}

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

/** Saves the games of one month. Returns how many were new. */
async function fetchMonth(user: string, month: string): Promise<number> {
  const all = await chesscom.monthGames(user, month).catch(async (error: unknown) => {
    if (!(error instanceof ChessComError) || error.status !== 404) throw error;
    // Either a month without games or a wrong name. This throws if it is the name.
    await chesscom.listMonths(user);
    return [];
  });
  // Some games end before the first move.
  const games = all.filter((g) => /\b1\. /.test(g.pgn!)).map(fromChessCom);
  const added = await store.addGames(games);
  // chess.com publishes with a delay, so a month stays open for a few days after it ends.
  const closed = Date.parse(`${shiftMonth(month, 1).replace('/', '-')}-04`) < Date.now();
  await store.putMonth({ id: `${user}/${month}`, complete: closed, games: games.length });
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
    if (!saved.get(month)?.complete) added += await fetchMonth(user, month);
  return added;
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

/** Saves a pasted PGN and returns its game id. Pasting the same game twice gives the same id. */
export async function addPgn(pgn: string): Promise<string> {
  const game = parsePgn(pgn);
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
      rated: false,
      chesscomAccuracy: null,
      opening: openingFromUrl(game.headers['ECOUrl']),
      updatedAt: Date.now(),
    },
  ]);
  return id;
}
