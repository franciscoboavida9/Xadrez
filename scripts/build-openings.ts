/** Rebuilds packages/core/src/openings-data.json from lichess-org/chess-openings (CC0). */
import { writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

const positions: Record<string, [string, string] | 0> = {};
for (const volume of ['a', 'b', 'c', 'd', 'e']) {
  const response = await fetch(`${SOURCE}/${volume}.tsv`);
  if (!response.ok) throw new Error(`${volume}.tsv: ${response.status}`);
  for (const line of (await response.text()).trim().split('\n').slice(1)) {
    const [eco, name, pgn] = line.split('\t') as [string, string, string];
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });
    // Positions on the way to a named one are book too, just without a name of their own.
    for (const move of history) positions[key(move.after)] ??= 0;
    positions[key(history.at(-1)!.after)] = [eco, name];
  }
}
writeFileSync('packages/core/src/openings-data.json', JSON.stringify(positions));
console.log(Object.keys(positions).length, 'book positions');
