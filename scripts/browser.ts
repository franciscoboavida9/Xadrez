/**
 * Opens the app in a headless browser for checks and screenshots.
 *
 * chess.com answers headless browsers with a bot challenge, so its API is replayed from the games
 * that scripts/games.ts downloaded. Everything else is the real app.
 */
import { existsSync, readFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { allGames, PLAYER } from './games';

export const URL_BASE = process.env['APP_URL'] ?? 'http://localhost:5173';
export const SEED = process.env['SEED'] ?? 'scripts/.cache/seed.json';

export async function openApp(
  viewport = { width: 1440, height: 1000 },
  { seed = true } = {},
): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const games = await allGames();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await context.route('https://api.chess.com/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    const month = /\/games\/(\d{4})\/(\d{2})$/.exec(path);
    if (month)
      return json({
        games: games.filter((g) => {
          const date = new Date(g.end_time * 1000).toISOString();
          return date.startsWith(`${month[1]}-${month[2]}`);
        }),
      });
    if (path.endsWith('/archives')) {
      const months = new Set(
        games.map((g) => new Date(g.end_time * 1000).toISOString().slice(0, 7).replace('-', '/')),
      );
      return json({ archives: [...months].map((m) => `https://api.chess.com/pub/x/games/${m}`) });
    }
    const name = path.split('/').pop();
    const country = name === PLAYER ? 'PT' : name === 'shimm38' ? 'SG' : 'XX';
    return json({ country: `https://api.chess.com/pub/country/${country}` });
  });
  if (seed && existsSync(SEED)) {
    await page.goto(`${URL_BASE}/settings`);
    await page.setInputFiles('input[type=file]', {
      name: 'seed.json',
      mimeType: 'application/json',
      buffer: readFileSync(SEED),
    });
    await page.getByText('Backup imported.').waitFor();
  }
  return { page, errors, close: () => browser.close() };
}
