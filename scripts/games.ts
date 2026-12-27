/** Downloads the player's games into scripts/.cache (git-ignored) for tests and calibration. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ChessComClient, type ChessComGame } from '../packages/core/src';

const DIR = 'scripts/.cache';
export const PLAYER = 'franciscoboavida';

export async function allGames(): Promise<ChessComGame[]> {
  const file = `${DIR}/games.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as ChessComGame[];
  mkdirSync(DIR, { recursive: true });
  const client = new ChessComClient();
  const games: ChessComGame[] = [];
  for (const month of await client.listMonths(PLAYER))
    games.push(...(await client.monthGames(PLAYER, month)).body);
  writeFileSync(file, JSON.stringify(games));
  return games;
}
