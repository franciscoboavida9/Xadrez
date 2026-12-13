/**
 * Times what Francisco waits for, in a real browser: the game list, a full analysis of one fixed
 * 40-move blitz game, and opening it again. Usage: npm run perf [-- <app url> <runs>]
 * Run it against a production build (npm run build, then npm run preview).
 */
import { parsePgn } from '../packages/core/src';
import { openApp, SEED } from './browser';
import { allGames } from './games';

const url = process.argv[2] ?? 'http://localhost:4173';
const runs = Number(process.argv[3] ?? 3);
/** Present once the analysis is complete. */
const DONE = process.env['DONE_SELECTOR'] ?? '[data-analysis="done"]';

const sample = (await allGames()).find(
  (g) =>
    g.time_class === 'blitz' && g.end_time > 1_790_000_000 && parsePgn(g.pgn!).moves.length === 80,
)!;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
const show = (label: string, values: number[]) =>
  console.log(
    `${label.padEnd(44)} ${(median(values) / 1000).toFixed(2)} s   (${values.map((v) => (v / 1000).toFixed(2)).join(', ')})`,
  );

const lists: number[] = [];
const firsts: number[] = [];
const analyses: number[] = [];
const cached: number[] = [];
console.log('sample game', sample.uuid, 'seed', SEED);
for (let run = 0; run < runs; run++) {
  const { page, close } = await openApp({ width: 1440, height: 1000 }, { seed: true });
  const time = async (action: () => Promise<unknown>, selector: string) => {
    const start = Date.now();
    await action();
    await page.locator(selector).first().waitFor({ timeout: 300_000 });
    return Date.now() - start;
  };
  const row = '[data-testid="game-list"] a';
  lists.push(await time(() => page.goto(url), row));
  await page.waitForTimeout(4000);
  const game = `${url}/game/${sample.uuid}`;
  firsts.push(await time(() => page.goto(game), 'main'));
  analyses.push(firsts.at(-1)! + (await time(async () => undefined, DONE)));
  await page.goto(url);
  await page.locator(row).first().waitFor();
  cached.push(await time(() => page.goto(game), DONE));
  await close();
}
show('List, 3,253 saved games', lists);
show('Full analysis, 80 half-moves', analyses);
show('Same game again, from cache', cached);
