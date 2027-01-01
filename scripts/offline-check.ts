/**
 * Goes through the life of the offline copy with production builds: tsx scripts/offline-check.ts [chromium|webkit]
 * Not with webkit without a reason: there the service worker gets past the saved games and asks the real chess.com.
 * First visit, no internet, a slow server, a new version that breaks off, the new version, and the
 * switch that takes it away. Prints what is wrong, and ends with 1 if anything is.
 */
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium, webkit, type Page } from '@playwright/test';
import { build, type InlineConfig } from 'vite';
import { MAIA_MODEL_FILE, parsePgn } from '../packages/core/src';
import { openApp } from './browser';
import { allGames } from './games';

const PORT = 5193;
const URL_BASE = `http://localhost:${PORT}`;
const root = join(import.meta.dirname, '../apps/web');
const work = mkdtempSync(join(tmpdir(), 'chess-offline-'));
const started = Date.now();
let failed = 0;
const check = (what: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failed++;
  console.log(
    `${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${ok ? 'ok    ' : 'FAILED'} ${what}`,
    ok ? '' : detail,
  );
};

/** Builds the app the way Vercel does. */
async function make(name: string, config: InlineConfig = {}): Promise<string> {
  const outDir = join(work, name);
  await build({
    ...config,
    root,
    logLevel: 'error',
    build: { ...config.build, outDir, emptyOutDir: true },
  });
  return outDir;
}
const engineOf = (dist: string) =>
  /\/engine\/\w+\/[\w-]+\.js/.exec(readFileSync(join(dist, 'sw.js'), 'utf8'))![0];

const a = await make('a');
const MODEL = `/models/${MAIA_MODEL_FILE}`;
/** Another version: other file names, another engine and rating model, and a title to know it by. */
const b = await make('b', {
  build: {
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/b[name]-[hash].js',
        chunkFileNames: 'assets/b[name]-[hash].js',
      },
    },
  },
  plugins: [
    {
      name: 'version-b',
      enforce: 'pre',
      config() {
        process.env['VITE_ENGINE_URL'] = process.env['VITE_ENGINE_URL']!.replace(
          '/engine/',
          '/engine/b',
        );
      },
      transform: (code, id) => (id.endsWith('main.tsx') ? `${code}\ndocument.title = 'B';` : null),
      writeBundle() {
        const version = engineOf(a).split('/')[2]!;
        renameSync(join(work, 'b/engine', version), join(work, 'b/engine', `b${version}`));
        // Another name of the maker (field 3), so it still is a model that works.
        appendFileSync(join(work, 'b', MODEL), Buffer.from([0x1a, 1, 0x42]));
      },
    },
  ],
});
process.env['OFFLINE'] = 'off';
const off = await make('off');

/** Serves a build like Vercel does, by the rules in vercel.json. */
const rules = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const matches = (source: string, path: string) => new RegExp(`^${source}$`).test(path);
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};
function answer(dist: string, path: string) {
  const isFile = (url: string) => existsSync(join(dist, url)) && statSync(join(dist, url)).isFile();
  const rewritten = rules.rewrites.find(({ source }) => matches(source, path))?.destination;
  const file = isFile(path) ? path : rewritten;
  const headers = Object.fromEntries(
    rules.headers
      .filter(({ source }) => matches(source, path))
      .flatMap(({ headers }) => headers.map(({ key, value }) => [key, value])),
  );
  return { file: file && join(dist, file), headers };
}
const site = { dist: a, slow: false, broken: null as string | null };
let server: Server;
async function online(): Promise<void> {
  server = createServer((request, response) => {
    const path = new URL(request.url!, URL_BASE).pathname;
    if (path === site.broken) return void request.socket.destroy();
    if (site.slow) return;
    const { file, headers } = answer(site.dist, path);
    if (!file) return void response.writeHead(404).end();
    // Without the browser's own cache, so that everything that works offline comes from ours.
    response.writeHead(200, {
      ...headers,
      // Except for the model: an old one there must not come back.
      ...(path !== MODEL && { 'Cache-Control': 'no-store' }),
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    });
    response.end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(PORT, resolve));
}
async function offline(): Promise<void> {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

const cacheOf = (path: string) => answer(a, path).headers['Cache-Control'] ?? '';
check('sw.js is not cached', cacheOf('/sw.js').includes('max-age=0'), cacheOf('/sw.js'));
// Vercel sends the same header with a 404, so a long time would keep a page blank that was opened during a deploy.
check(
  'the engine is cached for minutes',
  cacheOf(engineOf(a)) === 'public, max-age=300',
  cacheOf(engineOf(a)),
);
check('a page is found at /game/x', Boolean(answer(a, '/game/x').file?.endsWith('index.html')));
check('a missing sw.js is not a page', !rules.rewrites.some((r) => matches(r.source, '/sw.js')));

const { uuid } = (await allGames())
  .sort((x, y) => y.end_time - x.end_time)
  .find(({ pgn }) => pgn && parsePgn(pgn).moves.length > 60)!;
/** Games without ratings, so that the rating model runs. */
const pasted = (moves: string) => `[White "A"]\n[Black "B"]\n\n${moves} *`;
const DONE = '[data-analysis="done"]';

await online();
const app = await openApp(undefined, {
  engine: process.argv[2] === 'webkit' ? webkit : chromium,
  serviceWorkers: 'allow',
});
const context = app.page.context();
app.page.setDefaultTimeout(10_000);

const list = (page: Page) => page.locator('[data-testid="game-list"] a').first().waitFor();
const TITLE = /<title>(.*)<\/title>/.exec(readFileSync(join(root, 'index.html'), 'utf8'))![1];
const title = (page: Page) => page.title();
const cacheNames = (page: Page) => page.evaluate(() => caches.keys());
const inWorker = (dist: string, name: string) =>
  new RegExp(`"${name}":"(\\w+)"`).exec(readFileSync(join(dist, 'sw.js'), 'utf8'))![1]!;
const versionOf = (dist: string) => `app-${inWorker(dist, 'version')}`;
const usedOf = (dist: string) => `used-${inWorker(dist, 'usedVersion')}`;
const filesOf = (dist: string) =>
  Object.keys(
    JSON.parse(/"files":(\{.*?\})/.exec(readFileSync(join(dist, 'sw.js'), 'utf8'))![1]!) as object,
  );
/** Waits until something in the page is so. */
async function until(page: Page, what: string, test: () => Promise<unknown>) {
  for (const end = Date.now() + 10_000; ; await page.waitForTimeout(100)) {
    const now = await test().catch((error: Error) => error.message);
    if (now === true) return check(what, true);
    if (Date.now() > end) return check(what, false, now);
  }
}
const workers = (page: Page) =>
  page.evaluate(async () => {
    const found = await navigator.serviceWorker.getRegistration();
    return found
      ? `${found.active?.state} ${found.waiting?.state} ${found.installing?.state}`
      : 'none';
  });
async function paste(page: Page, moves: string) {
  await page.goto(URL_BASE);
  await page.getByRole('button', { name: 'Paste PGN' }).click();
  await page.locator('textarea').fill(pasted(moves));
  await page.getByRole('button', { name: 'Analyse this game' }).click();
  await page.locator(DONE).waitFor({ timeout: 30_000 });
}
/** The big files that were kept, with their sizes. */
const kept = (page: Page, dist: string) =>
  page.evaluate(async (name) => {
    const cache = await caches.open(name);
    const sizes: Record<string, number> = {};
    for (const request of await cache.keys())
      sizes[new URL(request.url).pathname] = (await (await cache.match(request))!.blob()).size;
    return sizes;
  }, usedOf(dist));
const sizeIn = (dist: string) => statSync(join(dist, MODEL)).size;

async function firstVisit(page: Page) {
  await page.goto(URL_BASE);
  await list(page);
  await until(page, 'the first visit installs it', async () => {
    const state = await workers(page);
    return state === 'activated undefined undefined' || state;
  });
  // From here on chess.com cannot be reached. Playwright does not replay it for WebKit once there is a
  // service worker, and the real one is not for headless browsers.
  await context.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) =>
      String(input).startsWith('https://api.chess.com/')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : original(input, init);
  });
  check('big files are not downloaded unasked', !(MODEL in (await kept(page, a))));
  await paste(page, '1. e4 e5 2. Nf3 Nc6');
  await until(page, 'the rating model is kept once used', async () => {
    const files = await kept(page, a);
    return (files[MODEL] === sizeIn(a) && Object.keys(files).join().includes('ort-wasm')) || files;
  });
}

async function withoutInternet(page: Page) {
  await offline();
  const reviewed = page.url();
  await page.reload();
  await page.locator(DONE).waitFor();
  check('offline: a saved review opens at its address', page.url() === reviewed);
  await page.goto(URL_BASE);
  await list(page);
  await page.getByText(/Could not sync/).waitFor();
  check('offline: the list, and the message', true);
  const start = Date.now();
  await page.locator(`a[href="/game/${uuid}"] .cl-outcome`).click();
  await page.locator(DONE).waitFor({ timeout: 60_000 });
  check(`offline: a whole new analysis (${((Date.now() - start) / 1000).toFixed(1)} s)`, true);
  await page.reload();
  await page.locator(DONE).waitFor();
  check('offline: it is saved', true);
  // Its worker works out the numbers of that game now, for the first time.
  await page.goto(URL_BASE);
  await page.locator(`a[href="/game/${uuid}"] .cl-game-accuracy`).waitFor();
  check('offline: its accuracy in the list', true);
  const warnings: string[] = [];
  page.on('console', (message) => warnings.push(message.text()));
  await paste(page, '1. d4 d5 2. c4 e6');
  await page.waitForTimeout(1500);
  check(
    'offline: the rating model works',
    !warnings.some((text) => text.includes('Rating model')),
    warnings,
  );
}

async function slowServer(page: Page) {
  site.slow = true;
  await online();
  const start = Date.now();
  await page.goto(URL_BASE);
  await list(page);
  const seconds = (Date.now() - start) / 1000;
  check(`a server that does not answer (${seconds.toFixed(1)} s)`, seconds < 5, seconds);
  site.slow = false;
}

async function brokenUpdate(page: Page) {
  site.dist = b;
  site.broken = engineOf(b).replace('.js', '.wasm');
  await page.goto(URL_BASE);
  await list(page);
  check('the new version shows on the first load', (await title(page)) === 'B', await title(page));
  await page.waitForTimeout(4000);
  const state = await workers(page);
  check('an install that breaks off fails', state === 'activated undefined undefined', state);
  await offline();
  await page.reload();
  await list(page);
  check('after it the old version still opens', (await title(page)) === TITLE);
  site.broken = null;
  await online();
}

/** `old` still shows the version before. */
async function update(old: Page) {
  const page = await context.newPage();
  await page.goto(URL_BASE);
  await list(page);
  check('the new version shows next to an old tab', (await title(page)) === 'B');
  await until(page, 'the new version waits for the old tab', async () => {
    const state = await workers(page);
    return state === 'activated installed undefined' || state;
  });
  await page.reload();
  await page.waitForTimeout(2500);
  check('and keeps waiting', (await workers(page)) === 'activated installed undefined');

  check('the old engine is gone from the server', !answer(b, engineOf(a)).file);
  await old.locator(`a[href="/game/${uuid}"] .cl-outcome`).click();
  await old.getByRole('button', { name: 'Start Review' }).click();
  await old.getByRole('tab', { name: 'Analysis' }).click();
  await old.locator('.cl-engine-line').first().waitFor();
  check('the old tab still starts its engine', (await title(old)) === TITLE);
  const answers = await old.evaluate(
    (urls) => Promise.all(urls.map(async (url) => (await fetch(url)).ok)),
    filesOf(a),
  );
  check('the old tab still has all its files', answers.every(Boolean));

  await old.close();
  await page.close();
  // Closing takes the browser a moment, in which the new version takes over.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return context.newPage();
}

async function afterClosing(page: Page) {
  await page.goto(URL_BASE);
  await until(page, 'once all tabs were closed, the old copy is deleted', async () => {
    const names = await cacheNames(page);
    const own = [versionOf(b), usedOf(b)];
    return (names.includes(own[0]!) && names.every((name) => own.includes(name))) || names;
  });
  // Its first install broke off.
  const missing = await page.evaluate(
    async ([name, urls]) => {
      const cache = await caches.open(name);
      const found = await Promise.all(urls.map((url) => cache.match(url)));
      return urls.filter((_, i) => !found[i]);
    },
    [versionOf(b), filesOf(b)] as const,
  );
  check('the new copy is complete', missing.length === 0, missing);
  await paste(page, '1. g3 g6 2. Bg2 Bg7');
  await until(page, 'a changed rating model is fetched again', async () => {
    const files = await kept(page, b);
    return files[MODEL] === sizeIn(b) || files;
  });
  await offline();
  await page.goto(`${URL_BASE}/game/${uuid}`);
  await page.locator(DONE).waitFor();
  check('offline: the new version', (await title(page)) === 'B', await title(page));
  await paste(page, '1. c4 c5 2. Nc3 Nc6');
  check('offline: the new engine', true);
}

/** The next version, for someone who never closes the tab. */
async function onlyReloading(page: Page) {
  site.dist = a;
  await online();
  await page.goto(URL_BASE);
  await until(page, 'the next version installs', async () => {
    const state = await workers(page);
    return state === 'activated installed undefined' || state;
  });
  await offline();
  await page.reload();
  await list(page);
  check('offline: it opens without closing the tab', (await title(page)) === TITLE);
  await paste(page, '1. e4 c5 2. Nf3 d6');
  check('offline: with its engine', true);
  await online();
}

async function switchOff(page: Page) {
  const other = await context.newPage();
  await other.goto(URL_BASE);
  await list(other);
  site.dist = off;
  await page.goto(URL_BASE);
  await until(page, 'OFFLINE=off removes the worker, with two tabs open', async () => {
    const state = await workers(page);
    return state === 'none' || state;
  });
  // An old tab that was just opened does this after the switch.
  await other.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => undefined));
  await page.reload();
  await until(page, 'and the copies, also when an old tab registers it again', async () => {
    const names = await cacheNames(page);
    return (names.length === 0 && (await workers(page)) === 'none') || names;
  });
  await list(page);
  check('the saved games are still there', true);
  await other.reload();
  await list(other);
  await other.waitForTimeout(2500);
  check('the other tab opens too, without copies', (await cacheNames(other)).length === 0);
  await offline();
  const answer = await page.reload().catch(() => null);
  check('and nothing answers without the server', answer === null);
}

try {
  await firstVisit(app.page);
  await withoutInternet(app.page);
  await slowServer(app.page);
  await brokenUpdate(app.page);
  const page = await update(app.page);
  await afterClosing(page);
  await onlyReloading(page);
  await switchOff(page);
} catch (error) {
  check('it stopped', false, error);
}
await app.close();
rmSync(work, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'All fine');
process.exit(failed ? 1 : 0);
