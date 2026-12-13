/**
 * Checks our copy of the Lichess accuracy formula against Lichess's own numbers, on the games of a
 * public Lichess tournament that its users had analysed. Usage: npx tsx scripts/lichess.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { lichessAccuracy } from '../packages/core/src';
import { CACHE, COLORS } from './calibration';

const TOURNAMENT = '83oZyXNw';
const FILE = `${CACHE}/lichess.ndjson`;

interface LichessGame {
  winner?: 'white' | 'black';
  analysis?: { eval?: number; mate?: number }[];
  players: Record<'white' | 'black', { analysis?: { accuracy: number } }>;
}

if (!existsSync(FILE)) {
  const response = await fetch(
    `https://lichess.org/api/tournament/${TOURNAMENT}/games?evals=true&accuracy=true`,
    { headers: { Accept: 'application/x-ndjson' } },
  );
  if (!response.ok) throw new Error(`Lichess answered ${response.status}`);
  writeFileSync(FILE, await response.text());
}
const games = readFileSync(FILE, 'utf8')
  .split('\n')
  .flatMap((line) => {
    try {
      return [JSON.parse(line) as LichessGame];
    } catch {
      return []; // the last line of a download that was cut off
    }
  })
  .filter((game) => game.analysis);

let players = 0;
let same = 0;
for (const { analysis, winner, players: sides } of games) {
  const cps = analysis!.map(({ eval: cp, mate }) =>
    mate === undefined ? cp! : (mate || (winner === 'white' ? 1 : -1)) > 0 ? 1000 : -1000,
  );
  // Lichess assumes +0.15 for the starting position.
  const ours = lichessAccuracy([15, ...cps]);
  for (const color of COLORS) {
    players++;
    if (Math.round(ours[color]!) === sides[color].analysis!.accuracy) same++;
  }
}
console.log(
  `${games.length} games: the same accuracy as Lichess for ${same} of ${players} players`,
);
