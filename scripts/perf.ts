/**
 * Times what Francisco waits for, in a real browser: the game list, a full analysis of one fixed
 * 40-move blitz game, and opening it again. Usage: npm run perf [-- <app url> <runs> <deep>]
 * Run it against a production build (npm run build, then npm run preview).
 */
import { parsePgn } from '../packages/core/src';
import { openApp } from './browser';
import { allGames, PLAYER } from './games';

const url = process.argv[2] ?? 'http://localhost:4173';
const runs = Number(process.argv[3] ?? 3);
const strength = process.argv[4] === 'deep' ? 'deep' : 'fast';
const DONE = '[data-analysis="done"]';

const sample = (await allGames()).find(
  (g) =>
    g.time_class === 'blitz' && g.end_time > 1_790_000_000 && parsePgn(g.pgn!).moves.length === 80,
)!;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
const show = (label: string, values: number[]) =>
  console.log(
    `${label.padEnd(36)} ${(median(values) / 1000).toFixed(2)} s   (${values.map((v) => (v / 1000).toFixed(2)).join(', ')})`,
  );

const lists: number[] = [];
const analyses: number[] = [];
const reopened: number[] = [];
console.log('sample game', sample.uuid, strength);
for (let run = 0; run < runs; run++) {
  const { page, close } = await openApp();
  const time = async (action: () => Promise<unknown>, selector: string) => {
    const start = Date.now();
    await action();
    await page.locator(selector).first().waitFor({ timeout: 300_000 });
    return Date.now() - start;
  };
  await page.addInitScript(
    (value) => localStorage.setItem('chess-review-settings', value),
    JSON.stringify({ username: PLAYER, strength }),
  );
  const link = `a[href="/game/${sample.uuid}"]`;
  await page.goto(url);
  // Save every month up to the sample game.
  await page.getByText(/checked at/).waitFor();
  while (!(await page.locator(link).count())) {
    await page.getByRole('button', { name: 'Load more' }).click();
    await page.waitForTimeout(300);
  }
  // With an empty page and a warm engine, as when a person opens the app and picks a game.
  lists.push(await time(() => page.goto(url), '[data-testid="game-list"] a'));
  await page.waitForTimeout(4000);
  while (!(await page.locator(link).count())) {
    await page.getByRole('button', { name: 'Load more' }).click();
    await page.waitForTimeout(300);
  }
  analyses.push(await time(() => page.locator(link).click(), DONE));
  reopened.push(await time(() => page.reload(), DONE));
  await close();
}
show('Game list from saved games', lists);
show('Full analysis, 80 half-moves', analyses);
show('Same game again, page reloaded', reopened);
