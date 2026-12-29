/**
 * Opens the built site and goes from the list to the end of a review: npm run build, then tsx scripts/site-check.ts
 * GitHub runs it on every push. It ends with 1 if the page crashes or a step does not come. It uses a made-up game
 * and never asks chess.com.
 */
import { join } from 'node:path';
import { preview } from 'vite';
import type { ChessComGame } from '../packages/core/src';
import { openApp } from './browser';

const PLAYER = 'example-player';
const MOVES =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 ' +
  '10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';
const PLIES = 33;
const url = 'https://www.chess.com/game/live/1';
const game: ChessComGame = {
  url,
  uuid: 'site-check',
  time_control: '600',
  time_class: 'rapid',
  end_time: Date.UTC(2026, 11, 1, 12) / 1000,
  rated: true,
  rules: 'chess',
  white: { username: PLAYER, rating: 1500, result: 'win' },
  black: { username: 'example-opponent', rating: 1500, result: 'checkmated' },
  pgn: `[White "${PLAYER}"]
[Black "example-opponent"]
[Result "1-0"]
[UTCDate "2026.12.01"]
[UTCTime "11:50:00"]
[WhiteElo "1500"]
[BlackElo "1500"]
[TimeControl "600"]
[Link "${url}"]

${MOVES} 1-0`,
};

const server = await preview({
  root: join(import.meta.dirname, '../apps/web'),
  logLevel: 'error',
  preview: { port: 5194, strictPort: true },
});
const { page, errors, close } = await openApp(undefined, { player: PLAYER, saved: [game] });
let step = 'the game list';
try {
  await page.goto('http://localhost:5194');
  await page.getByTestId('game-list').getByRole('link').first().click({ timeout: 20_000 });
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
