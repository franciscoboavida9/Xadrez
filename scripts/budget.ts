/**
 * Compares search budgets with a deep reference search on real games: how long they take and how
 * often they change the verdict. Usage: npx tsx scripts/budget.ts <workers>
 */
import {
  EnginePool,
  evaluateGame,
  findOpening,
  parsePgn,
  reviewGame,
  winPercent,
  type GameReview,
  type OpeningBook,
} from '../packages/core/src';
import openings from '../packages/core/src/openings-data.json';
import { nodeTransport } from './engine';
import { allGames } from './games';

const book = openings as unknown as OpeningBook;
const pool = new EnginePool(nodeTransport, Number(process.argv[2] ?? 6));
await pool.warmUp();
const games = (await allGames())
  .slice(-400)
  .map((g) => parsePgn(g.pgn!))
  .filter((g) => g.moves.length >= 50 && g.moves.length <= 90)
  .filter((_, i) => i % 20 === 0)
  .slice(0, 8);
const positions = games.reduce((sum, game) => sum + game.moves.length + 1, 0);

async function run(nodes: number): Promise<{ seconds: number; reviews: GameReview[] }> {
  const start = performance.now();
  const reviews: GameReview[] = [];
  for (const game of games) {
    const { bookPlies } = findOpening(game, book);
    const evals = await evaluateGame(game, (request, signal) => pool.search(request, signal), {
      nodes,
      bookPlies,
      parallel: pool.size,
    });
    reviews.push(reviewGame(game, evals, book));
  }
  return { seconds: (performance.now() - start) / 1000, reviews };
}

const reference = await run(1_500_000);
console.log(
  `${games.length} games, ${positions} positions; reference ${reference.seconds.toFixed(0)} s`,
);
const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
for (const nodes of [30_000, 60_000, 100_000, 150_000, 250_000, 500_000]) {
  const { seconds, reviews } = await run(nodes);
  const pairs = reviews.flatMap((review, g) =>
    review.moves.map((move, i) => [move, reference.reviews[g]!.moves[i]!] as const),
  );
  const evalError = average(
    pairs.map(([a, b]) =>
      Math.abs(winPercent(a.evalAfter, 'white') - winPercent(b.evalAfter, 'white')),
    ),
  );
  const same = average(pairs.map(([a, b]) => Number(a.classification === b.classification)));
  const sameBad = average(
    pairs.map(([a, b]) => Number(BAD.has(a.classification) === BAD.has(b.classification))),
  );
  const accuracy = average(
    reviews.flatMap((review, g) =>
      (['white', 'black'] as const).map((c) =>
        Math.abs(review.stats[c].accuracy - reference.reviews[g]!.stats[c].accuracy),
      ),
    ),
  );
  console.log(
    `${String(nodes).padStart(7)} nodes: ${((seconds / positions) * 81).toFixed(1)} s per 40-move game, ` +
      `eval off by ${evalError.toFixed(1)}%, same label ${(same * 100).toFixed(0)}%, ` +
      `same good/bad ${(sameBad * 100).toFixed(0)}%, accuracy off by ${accuracy.toFixed(1)}`,
  );
}
pool.terminate();
process.exit(0);
