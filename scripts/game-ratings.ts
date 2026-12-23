/**
 * The last test of the Elo formula: 20 games of the account that nothing had been fitted on then (nos.
 * 85-104). fit-elo.ts uses them since, so they are no test for a new formula.
 * scripts/.cache/game-ratings.json has what the formula and the app before it said, saved before
 * anyone looked the games up on chess.com, and chess.com's Game Ratings (`theirs`) once they are read
 * from screenshots. The rules to pass were set before that too.
 *
 *   npx tsx scripts/game-ratings.ts
 */
import { readFileSync } from 'node:fs';
import type { ByColor } from '../packages/core/src';
import { CACHE, COLORS, mean } from './calibration';

interface RatedGame {
  no: number;
  names: ByColor<string>;
  ratings: ByColor<number>;
  /** Our accuracy, and the Elo of both formulas. */
  ours: ByColor<number>;
  predicted: ByColor<number>;
  old: ByColor<number>;
  theirs?: { accuracy: ByColor<number>; gameRating: ByColor<number> };
}

const all = JSON.parse(readFileSync(`${CACHE}/game-ratings.json`, 'utf8')) as RatedGame[];
const games = all.flatMap((game) => (game.theirs ? [{ ...game, theirs: game.theirs }] : []));
console.log(`${games.length} of ${all.length} games have chess.com's Game Ratings.`);

if (games.length > 0) {
  const off = (game: (typeof games)[number], by: 'predicted' | 'old') =>
    COLORS.map((color) => game[by][color] - game.theirs.gameRating[color]);
  const distance = (list: typeof games, by: 'predicted' | 'old') =>
    mean(list.flatMap((game) => off(game, by).map(Math.abs)));

  for (const game of games)
    for (const color of COLORS)
      console.log(
        [
          String(game.no).padStart(3),
          game.names[color].padEnd(24),
          String(game.ratings[color]).padStart(5),
          `accuracy ${game.ours[color].toFixed(1)} (theirs ${game.theirs.accuracy[color].toFixed(1)})`,
          `new ${game.predicted[color]}, old ${game.old[color]}, chess.com ${game.theirs.gameRating[color]}`,
        ].join('  '),
      );

  // Whole games are drawn, because the two players of one are not independent.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gains = Array.from({ length: 4000 }, () => {
    const drawn = games.map(() => games[Math.floor(random() * games.length)]!);
    return distance(drawn, 'old') - distance(drawn, 'predicted');
  }).sort((a, b) => a - b);
  const [low, high] = [gains[100]!, gains[3899]!];
  const bias = mean(games.flatMap((game) => off(game, 'predicted')));
  const apart = games.filter(
    ({ theirs: { accuracy } }) => Math.abs(accuracy.white - accuracy.black) >= 10,
  );
  const inOrder = apart.filter(
    ({ theirs: { accuracy }, predicted }) =>
      (predicted.white - predicted.black) * (accuracy.white - accuracy.black) > 0,
  );

  const rule = (text: string, passed: boolean) =>
    console.log(`${passed ? 'pass' : 'FAIL'}  ${text}`);
  console.log();
  const error = distance(games, 'predicted');
  rule(`average distance ${error.toFixed(0)}, at most 200`, error <= 200);
  rule(
    `better than the old app (${distance(games, 'old').toFixed(0)}), 95% range of the gain ${low.toFixed(0)} to ${high.toFixed(0)}`,
    low > 0,
  );
  rule(`bias ${bias.toFixed(0)}, within 75`, Math.abs(bias) <= 75);
  rule(
    `better player higher in ${inOrder.length} of ${apart.length} games with accuracies 10 apart, at least 90%`,
    inOrder.length >= 0.9 * apart.length,
  );
}
