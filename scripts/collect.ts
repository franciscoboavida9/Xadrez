/**
 * Collects a broad set of rated chess.com games for calibrating the Elo: an even spread over time
 * classes and ratings, from players that are not in the first 600 games. Every player is in at most
 * one game, so splitting by game is splitting by player.
 *
 * It walks from player to player through their opponents, always visiting next a player from the
 * time class and rating band that has the fewest games so far. Requests go one at a time, as
 * chess.com asks. Can be stopped and resumed: the games are added to scripts/.cache/broad.jsonl
 * (players visited before are asked again).
 *
 *   npx tsx scripts/collect.ts [games per band, default 40]
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { ChessComClient, ChessComError, type ChessComGame } from '../packages/core/src';
import { appendLine, BROAD_FILE, CACHE, hash, readLines, usable } from './calibration';
import { allGames } from './games';

const LIVE = ['bullet', 'blitz', 'rapid'] as const;
/** Bands 200 wide; the last one is everything from 2400 up. */
const BAND = 200;
const BANDS = 13;
const bandOf = (rating: number) => Math.min(BANDS - 1, Math.max(0, Math.floor(rating / BAND)));
const cellOf = (timeClass: string, rating: number) => `${timeClass}-${bandOf(rating)}`;
/** Gives up after this many players in a row add no game: the bands left may never fill. */
const PATIENCE = 2000;

const gameCell = (g: ChessComGame) => cellOf(g.time_class, (g.white.rating + g.black.rating) / 2);
const names = (g: ChessComGame) => [g.white.username.toLowerCase(), g.black.username.toLowerCase()];

if (process.argv[1]?.endsWith('collect.ts')) {
  const quota = Number(process.argv[2] ?? 40);
  // A run that was stopped halfway can leave half a line; the next game must start a line of its own.
  const path = `${CACHE}/${BROAD_FILE}`;
  if (existsSync(path) && !readFileSync(path, 'utf8').endsWith('\n')) appendFileSync(path, '\n');
  const cells = LIVE.flatMap((t) => Array.from({ length: BANDS }, (_, b) => `${t}-${b}`));
  const count = new Map(cells.map((c) => [c, 0]));
  const taken = new Set<string>();
  for (const g of readLines<ChessComGame>(BROAD_FILE)) {
    count.set(gameCell(g), (count.get(gameCell(g)) ?? 0) + 1);
    for (const name of names(g)) taken.add(name);
  }
  // Players of the first 600 games stay out, so the two sets are independent; their opponents are
  // where the walk starts.
  const known = new Set((await allGames()).flatMap(names));
  /** Players to visit, with the time class and rating they were last seen with. */
  const waiting = new Map<string, string>();
  const visited = new Set<string>();
  const meet = (g: ChessComGame) => {
    if (!usable(g)) return;
    for (const side of [g.white, g.black]) {
      const name = side.username.toLowerCase();
      if (!visited.has(name) && !taken.has(name))
        waiting.set(name, cellOf(g.time_class, side.rating));
    }
  };
  for (const g of await allGames()) meet(g);
  // Strong players are rare among the first opponents; the leaderboards add some.
  const response = await fetch('https://api.chess.com/pub/leaderboards').catch(() => null);
  const boards = response?.ok
    ? ((await response.json()) as Record<string, { username: string; score: number }[]>)
    : {};
  for (const timeClass of LIVE)
    for (const p of boards[`live_${timeClass}`] ?? []) {
      const name = p.username.toLowerCase();
      if (!taken.has(name) && !known.has(name)) waiting.set(name, cellOf(timeClass, p.score));
    }

  const client = new ChessComClient();
  const full = () => cells.every((c) => count.get(c)! >= quota);
  const started = Date.now();
  let visits = 0;
  let fruitless = 0;
  while (waiting.size > 0 && !full() && fruitless < PATIENCE) {
    // The player from the emptiest band; the hash breaks ties in a fixed order.
    let next = '';
    let best = Infinity;
    for (const [name, cell] of waiting) {
      const score = count.get(cell)! * 1e10 + (hash(name) % 1e10);
      if (count.get(cell)! < quota && score < best) [next, best] = [name, score];
    }
    if (!next) break; // Only full bands are left to visit.
    waiting.delete(next);
    visited.add(next);
    visits++;
    fruitless++;
    try {
      const months = await client.listMonths(next);
      const latest = months.at(-1);
      if (!latest) continue;
      const { body: games } = await client.monthGames(next, latest);
      games.forEach(meet);
      if (known.has(next)) continue;
      const choice = games
        .filter(
          (g) =>
            usable(g) &&
            count.get(gameCell(g))! < quota &&
            names(g).every((n) => !taken.has(n) && !known.has(n)),
        )
        .sort(
          (a, b) =>
            count.get(gameCell(a))! - count.get(gameCell(b))! || hash(a.uuid) - hash(b.uuid),
        )[0];
      if (!choice) continue;
      appendLine(BROAD_FILE, choice);
      count.set(gameCell(choice), count.get(gameCell(choice))! + 1);
      for (const name of names(choice)) taken.add(name);
      fruitless = 0;
    } catch (error) {
      console.warn(`Skipped ${next}:`, error instanceof Error ? error.message : error);
      // Still turned away after the client's own retries: wait a minute before asking again.
      if (error instanceof ChessComError && error.status === 429)
        await new Promise((resolve) => setTimeout(resolve, 60_000));
    }
    if (visits % 50 === 0) {
      const total = [...count.values()].reduce((a, b) => a + b, 0);
      const minutes = ((Date.now() - started) / 60000).toFixed(1);
      console.log(
        `${visits} players visited, ${total} games, ${waiting.size} waiting, ${minutes} min`,
      );
    }
  }
  for (const t of LIVE)
    console.log(
      t.padEnd(7),
      Array.from({ length: BANDS }, (_, b) => String(count.get(`${t}-${b}`)).padStart(4)).join(''),
    );
}
