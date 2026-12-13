import {
  ChessComClient,
  ChessComError,
  parsePgn,
  timeClassOf,
  type ChessComGame,
  type GameResult,
} from '@chess-review/core';
import { store, type GameRecord } from '../storage';

const client = new ChessComClient();

const DRAWS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);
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
  const result: GameResult =
    game.white.result === 'win' ? '1-0' : game.black.result === 'win' ? '0-1' : '1/2-1/2';
  const loser = result === '1-0' ? game.black : game.white;
  const reason = DRAWS.has(game.white.result) ? game.white.result : loser.result;
  return {
    id: game.uuid,
    source: 'chesscom',
    url: game.url,
    pgn: game.pgn!,
    playedAt: game.end_time * 1000,
    white: { name: game.white.username, rating: game.white.rating },
    black: { name: game.black.username, rating: game.black.rating },
    result,
    ending: ENDINGS[reason] ?? null,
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

async function fetchMonths(user: string, months: string[]): Promise<number> {
  let added = 0;
  for (const month of months) {
    const games = await client.monthGames(user, month).catch(async (error: unknown) => {
      if (!(error instanceof ChessComError) || error.status !== 404) throw error;
      // Either a month without games or a wrong name. This throws if it is the name.
      await client.listMonths(user);
      return [];
    });
    added += await store.addGames(games.filter((g) => /\b1\. /.test(g.pgn!)).map(fromChessCom));
    // chess.com publishes with a delay, so a month stays open for a few days after it ends.
    const closed = Date.parse(`${shiftMonth(month, 1).replace('/', '-')}-04`) < Date.now();
    await store.putMonth({ id: `${user}/${month}`, complete: closed });
  }
  return added;
}

async function knownMonths(user: string): Promise<Map<string, boolean>> {
  const records = (await store.listMonths()).filter((m) => m.id.startsWith(`${user}/`));
  return new Map(records.map((m) => [m.id.slice(user.length + 1), m.complete]));
}

/**
 * Brings the saved games up to date. Usually that is one request, for the current month; months
 * missed since the last visit are filled in too. Returns the number of new games.
 */
export async function syncRecent(username: string): Promise<number> {
  const user = username.trim().toLowerCase();
  const known = await knownMonths(user);
  const current = monthOf(Date.now());
  // The very first time there is little to see early in the month, so take the previous one too.
  const oldest = [...known.keys(), shiftMonth(current, -1)].sort()[0]!;
  const wanted: string[] = [];
  for (let month = current; month >= oldest; month = shiftMonth(month, -1))
    if (!known.get(month)) wanted.push(month);
  return fetchMonths(user, wanted);
}

/**
 * Loads months from before the oldest saved one, newest first, until at least `minimum` games
 * were added. Returns the number of new games; 0 means there is nothing older.
 */
export async function loadOlder(
  username: string,
  minimum: number,
  onProgress?: (added: number) => void,
): Promise<number> {
  const user = username.trim().toLowerCase();
  const known = await knownMonths(user);
  const months = (await client.listMonths(user)).reverse().filter((month) => !known.has(month));
  let added = 0;
  for (const month of months) {
    if (added >= minimum) break;
    added += await fetchMonths(user, [month]);
    onProgress?.(added);
  }
  return added;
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
      playedAt: game.date ? Date.parse(game.date) : Date.now(),
      white: game.white,
      black: game.black,
      result: game.result,
      ending: null,
      timeClass: timeClassOf(game.timeControl),
      timeControl: game.timeControl,
      rated: false,
      chesscomAccuracy: null,
      opening: openingFromUrl(game.headers['ECOUrl']),
      updatedAt: Date.now(),
    },
  ]);
  return id;
}
