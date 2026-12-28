/** Downloads a player's games into scripts/.cache (git-ignored) for tests, calibration and screenshots. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ChessComClient, type ChessComGame } from '../packages/core/src';

const DIR = 'scripts/.cache';
export const PLAYER = 'franciscoboavida';

/** All games of a player, or only those of the newest months. */
export async function allGames(player = PLAYER, newest = Infinity): Promise<ChessComGame[]> {
  const file = `${DIR}/${player === PLAYER ? 'games' : `games-${player}`}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as ChessComGame[];
  mkdirSync(DIR, { recursive: true });
  const client = new ChessComClient();
  const games: ChessComGame[] = [];
  for (const month of (await client.listMonths(player)).slice(-newest))
    games.push(...(await client.monthGames(player, month)).body);
  writeFileSync(file, JSON.stringify(games));
  return games;
}
