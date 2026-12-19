/**
 * Checks that the searches for a second-best move that `needsSecondLine` leaves out cannot change a
 * label, on every game with saved engine results that still have them. Usage:
 *   npx tsx scripts/second-lines.ts
 */
import { needsSecondLine, reviewGame } from '../packages/core/src';
import { savedEvals } from './analyse';
import { book, broadGames, sampleGames } from './calibration';

const saved = savedEvals('fast');
let [games, moves, second, dropped, changed] = [0, 0, 0, 0, 0];
for (const { uuid, parsed } of [...(await sampleGames()), ...broadGames()]) {
  const evals = saved.get(uuid)?.evals;
  if (!evals) continue;
  const fewer = evals.map((evaluation, i) => {
    const move = parsed.moves[i];
    if (evaluation.lines.length < 2 || !move) return evaluation;
    second++;
    if (needsSecondLine(move, parsed.moves[i - 1] ?? null, evaluation)) return evaluation;
    dropped++;
    return { ...evaluation, lines: [evaluation.lines[0]] as typeof evaluation.lines };
  });
  const labels = (from: typeof evals) =>
    reviewGame(parsed, from, book).moves.map((m) => m.classification);
  const without = labels(fewer);
  games++;
  moves += without.length;
  changed += labels(evals).filter((label, i) => label !== without[i]).length;
}
console.log(
  `${games} games, ${moves} moves: ${dropped} of ${second} second-best searches are not needed, ` +
    `${changed} labels change without them`,
);
