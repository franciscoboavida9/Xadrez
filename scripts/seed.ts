/** Analyses a few games in the real app and saves them as a backup for tests and screenshots. */
import { readFileSync, writeFileSync } from 'node:fs';
import { openApp, SEED, URL_BASE } from './browser';
import { allGames } from './games';

const games = await allGames();
const wanted = process.argv.slice(2);
const { page, errors, close } = await openApp(undefined, { seed: false });
await page.goto(URL_BASE);
await page.getByText(/Checked at/).waitFor();
await page.getByRole('button', { name: 'Load full history' }).click();
await page.getByText(/older games\./).waitFor({ timeout: 120_000 });
for (const id of wanted) {
  const game = games.find((g) => g.uuid === id)!;
  const start = Date.now();
  await page.goto(`${URL_BASE}/game/${id}`);
  await page.locator('[data-analysis="done"]').waitFor({ timeout: 300_000 });
  console.log(game.white.username, 'vs', game.black.username, `${(Date.now() - start) / 1000}s`);
}
await page.goto(`${URL_BASE}/settings`);
const [download] = await Promise.all([
  page.waitForEvent('download'),
  page.getByRole('button', { name: 'Export backup' }).click(),
]);
writeFileSync(SEED, readFileSync(await download.path()));
console.log('errors:', errors);
await close();
