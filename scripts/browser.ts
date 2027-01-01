/**
 * Opens the app in a headless browser for checks and screenshots.
 *
 * chess.com answers headless browsers with a bot challenge, so its API is replayed from the games
 * that scripts/games.ts downloaded. Lichess gives them no games either. Everything else is the real app.
 */
import {
  chromium,
  type BrowserContextOptions,
  type BrowserType,
  type Locator,
  type Page,
} from '@playwright/test';
import { parsePgn, type ChessComGame, type LichessGame } from '../packages/core/src';
import { allGames, PLAYER } from './games';

export const URL_BASE = process.env['APP_URL'] ?? 'http://localhost:5173';

export async function openApp(
  viewport = { width: 1440, height: 1000 },
  {
    engine = chromium,
    player = PLAYER,
    saved,
    lichess = [],
    settings = {},
    ...device
  }: BrowserContextOptions & {
    engine?: BrowserType;
    player?: string;
    /** The games chess.com has of this player. */
    saved?: ChessComGame[];
    /** The games Lichess has, of whoever is asked for. */
    lichess?: LichessGame[];
    /** More of the app's settings, such as the username on Lichess. */
    settings?: object;
  } = {},
): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const games = saved ?? (await allGames());
  const browser = await engine.launch();
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    // In WebKit its requests get past the replay below, to the real chess.com.
    serviceWorkers: 'block',
    ...device,
    viewport,
  });
  // The app asks for a username first; the saved games are this player's.
  await context.addInitScript(
    (settings) => {
      if (!localStorage.getItem('chess-review-settings'))
        localStorage.setItem('chess-review-settings', JSON.stringify(settings));
    },
    { username: player, ...settings },
  );
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await context.route('https://api.chess.com/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = (body: unknown) => route.fulfill({ json: body });
    const month = /\/games\/(\d{4})\/(\d{2})(\/pgn)?$/.exec(path);
    if (month) {
      const played = games.filter((g) => {
        const date = new Date(g.end_time * 1000).toISOString();
        return date.startsWith(`${month[1]}-${month[2]}`);
      });
      if (month[3]) return route.fulfill({ body: played.map((g) => g.pgn).join('\n\n') });
      return json({ games: played });
    }
    const control = /\/games\/live\/(\d+)\/(\d+)$/.exec(path);
    if (control) {
      const [, base, increment] = control;
      const name = increment === '0' ? base : `${base}+${increment}`;
      return json({ games: games.filter((g) => g.time_control === name) });
    }
    if (path.endsWith('/archives')) {
      const months = new Set(
        games.map((g) => new Date(g.end_time * 1000).toISOString().slice(0, 7).replace('-', '/')),
      );
      return json({ archives: [...months].map((m) => `https://api.chess.com/pub/x/games/${m}`) });
    }
    const name = path.split('/').pop();
    const country = name === PLAYER ? 'PT' : 'XX';
    return json({ country: `https://api.chess.com/pub/country/${country}` });
  });
  await context.route('https://lichess.org/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/users')) return route.fulfill({ json: [] });
    const limit = (name: string, otherwise: number) =>
      Number(url.searchParams.get(name) ?? otherwise);
    const speeds = url.searchParams.get('perfType')!.split(',');
    const found = lichess
      .filter((g) => g.createdAt >= limit('since', 0) && g.createdAt <= limit('until', Infinity))
      .filter((g) => speeds.includes(g.speed))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit('max', Infinity));
    return route.fulfill({ body: found.map((g) => JSON.stringify(g)).join('\n') });
  });
  return { page, errors, close: () => browser.close() };
}

/** Where to click to open a game of the list: not on the name, which can be a link of its own. Loads older months until it is there, the way a person would. */
export async function linkTo(page: Page, id: string): Promise<Locator> {
  const link = page.locator(`a[href="/game/${id}"]`);
  while (!(await link.count())) {
    await page.getByRole('button', { name: 'Load more' }).click();
    await page.waitForTimeout(300);
  }
  return link.locator('.cl-outcome');
}

/** The game that is timed: always the same blitz game of 40 moves a side. */
export const timedGame = async (): Promise<ChessComGame> =>
  (await allGames()).find(
    (g) =>
      g.time_class === 'blitz' &&
      g.end_time > 1_790_000_000 &&
      parsePgn(g.pgn!).moves.length === 80,
  )!;
