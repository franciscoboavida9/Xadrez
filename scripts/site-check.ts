/**
 * Opens the built site and goes from the list to the end of a review: npm run build, then tsx scripts/site-check.ts
 * GitHub runs it on every push. It ends with 1 if the page crashes or a step does not come. It uses a made-up game
 * and never asks chess.com.
 */
import { join } from 'node:path';
import { preview } from 'vite';
import { openApp } from './browser';
import { game, PLAYER, PLIES } from './demo-game';

const server = await preview({
  root: join(import.meta.dirname, '../apps/web'),
  logLevel: 'error',
  preview: { port: 5194, strictPort: true },
});
const { page, errors, close } = await openApp(undefined, { player: PLAYER, saved: [game] });
let step = 'the game list';
try {
  await page.goto('http://localhost:5194');
  await page.locator('a[href="/game/site-check"] .cl-outcome').click({ timeout: 20_000 });
  step = 'the analysis';
  const start = page.getByRole('button', { name: 'Start Review' });
  // GitHub's computers are slow.
  await start.or(page.getByRole('alert')).first().waitFor({ timeout: 120_000 });
  await start.click({ timeout: 5_000 });
  step = 'the review';
  const moves = page.getByTestId('move-list').getByRole('button');
  await moves.first().waitFor({ timeout: 10_000 });
  for (let ply = 0; ply < PLIES; ply++) await page.keyboard.press('ArrowRight');
  step = 'the last move';
  await page
    .getByTestId('move-list')
    .locator('[aria-current="true"]', { hasText: 'Rd8#' })
    .waitFor({ timeout: 10_000 });
} catch (error) {
  errors.push(`${step} did not come: ${String(error)}`);
  const alert = page.getByRole('alert');
  if (await alert.count()) errors.push(`The page says: ${await alert.first().innerText()}`);
}
await close();

// A browser that blocks the site's data throws on every use of localStorage. The page was blank once because of it.
const blocked = await openApp(undefined, { player: PLAYER, saved: [game] });
await blocked.page.addInitScript(`
  Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); },
  });
`);
await blocked.page.goto('http://localhost:5194');
await blocked.page
  .getByRole('button', { name: 'Or paste a PGN' })
  .waitFor({ timeout: 10_000 })
  .catch((error) => errors.push(`With blocked site data the page is blank: ${String(error)}`));
errors.push(...blocked.errors);
await blocked.close();
await server.close();
console.log(errors.length ? errors.join('\n') : 'The site opens, analyses and reviews a game.');
process.exit(errors.length ? 1 : 0);
