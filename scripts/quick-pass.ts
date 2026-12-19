/**
 * How far the first look (CONFIG.search.quickNodes) is from the final review: labels that change
 * afterwards, how many of those turn from good to bad or back, and the accuracy. On games spread evenly
 * over the 63 Game Review games. Usage: npx tsx scripts/quick-pass.ts [games] [nodes ...]
 */
import { EnginePool, evaluateGame, reviewGame } from '../packages/core/src';
import { savedEvals } from './analyse';
import { book, COLORS, mean, reviewGames } from './calibration';
import { nodeTransport } from './engine';

const BAD = new Set<string>(['inaccuracy', 'mistake', 'miss', 'blunder']);
const [count = 24, ...budgets] = process.argv.slice(2).map(Number);
const all = reviewGames();
const games = all.filter(
  (_, i) => Math.floor((i * count) / all.length) !== Math.floor(((i - 1) * count) / all.length),
);
const saved = savedEvals('fast');
const pool = new EnginePool(nodeTransport, 4);
for (const nodes of budgets.length ? budgets : [10_000, 20_000, 30_000]) {
  let [moves, changed, switched] = [0, 0, 0];
  const accuracy: number[] = [];
  await Promise.all(
    games.map(async ({ uuid, parsed, bookPlies }) => {
      const quick = await evaluateGame(parsed, (task, s) => pool.run(task, s), {
        nodes,
        bookPlies,
      });
      const [a, b] = [quick, saved.get(uuid)!.evals].map((e) => reviewGame(parsed, e, book));
      a!.moves.forEach(({ classification: first }, i) => {
        const last = b!.moves[i]!.classification;
        moves++;
        if (first !== last) changed++;
        if (BAD.has(first) !== BAD.has(last)) switched++;
      });
      for (const c of COLORS) accuracy.push(Math.abs(a!.stats[c].accuracy - b!.stats[c].accuracy));
    }),
  );
  const percent = (n: number) => `${((100 * n) / moves).toFixed(1)}%`;
  console.log(
    `${nodes / 1000}k: ${games.length} games, ${moves} moves; labels that change ${percent(changed)}, ` +
      `between good and bad ${percent(switched)}; accuracy moves ${mean(accuracy).toFixed(1)} on average`,
  );
}
process.exit(0);
