import type { GameResult, LichessGame, LichessPlayer, TimeClass } from '@chess-review/core';
import { store, type GameRecord, type MonthRecord } from '../storage';
import { lichess } from './client';
import { hasMoves, monthOf, savedMonths, shiftMonth, startOfMonth, userOf } from './months';
import { nameOf } from './sites';

const SPEEDS: Record<string, TimeClass> = {
  ultraBullet: 'bullet',
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  classical: 'rapid',
  correspondence: 'daily',
};
const ENDINGS: Record<string, string> = {
  mate: 'checkmate',
  resign: 'resignation',
  outoftime: 'timeout',
  timeout: 'abandonment',
  stalemate: 'stalemate',
  insufficientMaterialClaim: 'insufficient material',
};
/** Without a winner these are draws. In the others nobody won. */
const DRAWS = ['draw', 'stalemate', 'outoftime', 'insufficientMaterialClaim'];

/** Names of accounts have no space, so these two can be told apart from them. */
const playerInfo = ({ user, aiLevel, rating }: LichessPlayer) => ({
  name: user?.name ?? (aiLevel ? `Stockfish level ${aiLevel}` : 'Anonymous player'),
  rating: rating ?? null,
});

/** Null for a game the app cannot review: a variant, without moves, or still running. */
export function fromLichess(game: LichessGame): GameRecord | null {
  const { pgn, status, clock, daysPerTurn } = game;
  if (game.variant !== 'standard' || !pgn || !hasMoves(pgn)) return null;
  // Help with a running game is cheating.
  if (status === 'created' || status === 'started') return null;
  let result: GameResult = DRAWS.includes(status) ? '1/2-1/2' : '*';
  if (game.winner) result = game.winner === 'white' ? '1-0' : '0-1';
  let timeControl: string | null = null;
  if (clock) timeControl = `${clock.initial}${clock.increment ? `+${clock.increment}` : ''}`;
  else if (daysPerTurn) timeControl = `1/${daysPerTurn * 86400}`;
  return {
    id: `lichess-${game.id}`,
    source: 'lichess',
    url: `https://lichess.org/${game.id}`,
    pgn: pgn.trim(),
    playedAt: game.lastMoveAt,
    white: playerInfo(game.players.white),
    black: playerInfo(game.players.black),
    result,
    ending: ENDINGS[status] ?? null,
    timeClass: SPEEDS[game.speed] ?? 'unknown',
    timeControl,
    chesscomAccuracy: null,
    opening: game.opening?.name ?? null,
  };
}

/** Lichess sends 25 games a second, so each answer takes 4 seconds and shows its games at once. */
const PAGE = 100;
/** A game is only listed once it is over, and goes by when it began. None with a clock takes longer. */
const LONGEST_MS = 12 * 60 * 60_000;

const reviewable = (games: LichessGame[]) => games.map(fromLichess).filter((g) => g !== null);

/**
 * Saves what is new of the games that began in one month, until `wanted` says no. Calls `onGames` when the
 * list has some of it. Returns how many were new.
 */
async function fetchMonth(
  user: string,
  month: string,
  saved: MonthRecord | undefined,
  wanted: () => boolean,
  onGames?: (month: string) => void,
): Promise<number> {
  const asked = Date.now();
  const end = startOfMonth(shiftMonth(month, 1));
  const since = Math.max(startOfMonth(month), (saved?.upTo ?? 0) - LONGEST_MS);
  const record: MonthRecord = { complete: false, games: 0, ...saved, id: `${user}/${month}` };
  let added = 0;
  let found = 0;
  for (let until = end; ;) {
    const page = await lichess.games(nameOf(user), { since, until, max: PAGE });
    const games = reviewable(page);
    added += await store.addGames(games);
    // Also those that came with the list of somebody else.
    found += games.length;
    record.games = Math.max(record.games, found);
    const last = page.at(-1)?.createdAt ?? 0;
    const done = page.length < PAGE || last >= until;
    if (done) Object.assign(record, { upTo: asked, complete: asked > end + LONGEST_MS });
    await store.putMonth(record);
    if (record.games) onGames?.(month);
    if (done || !wanted()) return added;
    until = last;
  }
}

/**
 * Daily games can end months after they began, so they are asked for apart. Only those that ended in
 * the months that are saved: older ones come with their month.
 */
async function fetchDaily(user: string, oldest: string): Promise<number> {
  const games = reviewable(await lichess.games(nameOf(user), { max: 30, daily: true }));
  return store.addGames(games.filter(({ playedAt }) => playedAt >= startOfMonth(oldest)));
}

/** See `syncRecent`. */
export async function syncLichess(
  player: string,
  wanted: () => boolean,
  onGames?: (month: string) => void,
): Promise<number> {
  const user = userOf(player);
  const saved = await savedMonths(user);
  const current = monthOf(Date.now());
  const oldest = [...saved.keys(), current].sort()[0]!;
  let added = 0;
  for (let month = current; month >= oldest && wanted(); month = shiftMonth(month, -1))
    if (!saved.get(month)?.complete)
      added += await fetchMonth(user, month, saved.get(month), wanted, onGames);
  return wanted() ? added + (await fetchDaily(user, oldest)) : added;
}

/** The newest month up to `last` with games that is not saved yet, which it then is. Null without any. */
export async function olderLichessMonth(
  player: string,
  last: string,
  wanted: () => boolean,
  onGames?: (month: string) => void,
): Promise<string | null> {
  const user = userOf(player);
  const saved = await savedMonths(user);
  const oldest = [...saved.keys()].filter((month) => month <= last).sort()[0];
  let before = oldest ?? shiftMonth(last, 1);
  while (wanted()) {
    const [newest] = await lichess.games(nameOf(user), { until: startOfMonth(before) - 1, max: 1 });
    if (!newest) return null;
    const month = monthOf(newest.createdAt);
    // Nothing was played in between, so the next sync need not ask.
    for (let empty = shiftMonth(before, -1); empty > month; empty = shiftMonth(empty, -1))
      await store.putMonth({ id: `${user}/${empty}`, complete: true, games: 0 });
    await fetchMonth(user, month, undefined, wanted, onGames);
    if ((await savedMonths(user)).get(month)?.games) return month;
    before = month;
  }
  return null;
}
