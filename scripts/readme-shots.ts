/**
 * The images of the README, in docs/images, with `npm run dev` running:
 * npx tsx scripts/readme-shots.ts [film|clips|summary|phone|progress]... The parts do not depend on each other.
 * The film and the clips need Python with Pillow.
 * They show public games of a famous player. The other players in them get no name.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Locator, type Page } from '@playwright/test';
import { linkTo, openApp, URL_BASE } from './browser';
import { allGames } from './games';

const PLAYER = 'hikaru';
/** Nakamura against Carlsen, 5 November 2026. */
const GAME = 'aad5fe02-d939-11f1-ae89-6cfe54652c60';
/** Carlsen's blunder, counted in half moves. */
const PLY = 68;
/** Progress shows a change from 15 games on. That game is the newest. */
const GAMES = 16;
const DIR = 'docs/images';
const PC = { width: 1366, height: 768 };

const all = (await allGames(PLAYER, 3)).sort((a, b) => a.end_time - b.end_time);
const last = all.findIndex(({ uuid }) => uuid === GAME);
const saved = all.slice(last + 1 - GAMES, last + 1).map((game) => {
  let text = JSON.stringify(game);
  for (const { username } of [game.white, game.black])
    if (!/^(hikaru|magnuscarlsen)$/i.test(username)) text = text.replaceAll(username, 'Opponent');
  return JSON.parse(text) as typeof game;
});
mkdirSync(DIR, { recursive: true });

const save = (page: Page, name: string) =>
  page.screenshot({ path: `${DIR}/${name}.jpg`, type: 'jpeg', quality: 85 });

async function summary(page: Page) {
  await page.goto(URL_BASE);
  await (await linkTo(page, GAME)).click();
  await page.locator('[data-analysis="done"]').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(1000);
}

async function review(page: Page) {
  await page.goto(`${URL_BASE}/game/${GAME}?ply=${PLY}`);
  await page.getByTestId('move-list').waitFor();
  await page.waitForTimeout(1500);
}

/** A mouse pointer to see in the film: a browser without a window draws none. */
const POINTER = `addEventListener('DOMContentLoaded', () => {
  const pointer = document.createElement('div');
  pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;pointer-events:none';
  pointer.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2v17l4.5-4 3 7 3-1.3-3-6.7H18z" fill="#fff" stroke="#111" stroke-width="1.5"/></svg>';
  document.body.append(pointer);
  const follow = (e) => { pointer.style.transform = 'translate(' + (e.clientX - 4) + 'px,' + (e.clientY - 2) + 'px)'; };
  for (const type of ['pointermove', 'mousemove']) addEventListener(type, follow, true);
})`;

const mouse = { x: 640, y: 420 };
/** Moves the mouse at the speed of a hand. */
async function glide(page: Page, x: number, y: number) {
  const { x: fromX, y: fromY } = mouse;
  for (let i = 1; i <= 14; i++) {
    const part = (1 - Math.cos((Math.PI * i) / 14)) / 2;
    await page.mouse.move(fromX + (x - fromX) * part, fromY + (y - fromY) * part);
    await page.waitForTimeout(25);
  }
  Object.assign(mouse, { x, y });
}
async function glideTo(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await glide(page, box.x + box.width / 2, box.y + box.height / 2);
}
async function press(page: Page, target: Locator, wait: number) {
  await glideTo(page, target);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(wait);
}

async function drag(page: Page, from: string, to: string) {
  await glideTo(page, page.locator(`[data-square=${from}]`));
  await page.mouse.down();
  await glideTo(page, page.locator(`[data-square=${to}]`));
  await page.mouse.up();
}

/** Records what happens on the page, in real time. The answer writes the file. */
async function record(page: Page, name: string, act: () => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'xadrez-'));
  const cdp = await page.context().newCDPSession(page);
  const frames: { data: string; at: number }[] = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const at = metadata.timestamp! * 1000;
    // 15 a second at most. A newer picture takes the place of one that came just before.
    if (frames.length > 1 && at - frames.at(-2)!.at < 66) frames[frames.length - 1]!.data = data;
    else frames.push({ data, at });
    void cdp.send('Page.screencastFrameAck', { sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95 });
  await act();
  const end = Date.now();
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  const list = frames.map(({ data, at }, i) => {
    writeFileSync(join(folder, `${i}.jpg`), Buffer.from(data, 'base64'));
    return [`${i}.jpg`, Math.max(20, Math.round((frames[i + 1]?.at ?? end) - at))];
  });
  writeFileSync(join(folder, 'frames.json'), JSON.stringify(list));
  return () =>
    new Promise<void>((resolve, reject) => {
      spawn('python', ['scripts/webp.py', folder, `${DIR}/${name}.webp`], { stdio: 'inherit' })
        .on('error', reject)
        .on('exit', (code) => (code ? reject(new Error(`${name}: ${code}`)) : resolve()));
    });
}

/**
 * The browser's storage with every game listed, and analysed except the newest, for Progress. Making it takes over a
 * minute, so it is kept; delete the file after a change to the search or the saved data.
 */
const STATE = 'scripts/.cache/readme-state.json';
async function analysed() {
  if (!existsSync(STATE)) {
    const { page, close } = await openApp(PC, { player: PLAYER, saved });
    await page.goto(`${URL_BASE}/progress`);
    await analyseAll(page);
    // Playwright's types leave out the database.
    const state = (await page.context().storageState({ indexedDB: true })) as unknown as {
      origins: { indexedDB?: { stores: { name: string; records: unknown[] }[] }[] }[];
    };
    await close();
    // The app never asks for an older month again, so that game cannot be added later.
    for (const { stores } of state.origins.flatMap(({ indexedDB = [] }) => indexedDB))
      for (const store of stores.filter(({ name }) => ['analyses', 'results'].includes(name)))
        store.records = store.records.filter((record) => !JSON.stringify(record).includes(GAME));
    writeFileSync(STATE, JSON.stringify(state));
  }
  return STATE;
}

async function analyseAll(page: Page) {
  await page.getByRole('button', { name: /^Analyse \d+ games?$/ }).click();
  const cancel = page.getByRole('button', { name: 'Cancel' });
  await cancel.waitFor();
  await cancel.waitFor({ state: 'detached', timeout: 400_000 });
  await page.waitForTimeout(2000);
}

const parts = {
  /** A tour: filter, live analysis, review, Explain, Retry, Analysis, Progress. */
  async film() {
    const { page, errors, close } = await openApp(PC, {
      player: PLAYER,
      saved,
      storageState: await analysed(),
    });
    page.setDefaultTimeout(8000);
    await page.addInitScript(POINTER);
    await page.goto(URL_BASE);
    const game = await linkTo(page, GAME);
    const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
    const tab = (name: string) => page.getByRole('tab', { name, exact: true });
    const blunder = page.getByTestId('move-list').getByRole('button', { name: /^Kg8, Blunder/ });
    await page.waitForTimeout(800);
    const film = await record(page, 'film', async () => {
      await page.waitForTimeout(300);
      await press(page, button('Colour and opening'), 500);
      await press(page, button('Games as White'), 900);
      await press(page, game, 0);
      await page.locator('[data-analysis="done"]').waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1300);
      await press(page, button('Start Review'), 500);
      await press(page, button('Next'), 400);
      await press(page, blunder, 1500);
      await press(page, button('Explain'), 5000);
      await press(page, button('Resume'), 700);
      await press(page, button('Retry'), 900);
      await press(page, button('Hint'), 900);
      await drag(page, 'a1', 'd1');
      await page.waitForTimeout(1600);
      await press(page, tab('Analysis'), 2500);
      await press(page, button('Back to the summary'), 700);
      await press(page, page.getByRole('link', { name: 'Back', exact: true }), 600);
      await press(page, button('Colour and opening'), 200);
      await press(page, button('Games as White'), 400);
      await press(page, tab('Progress'), 2200);
      await press(page, button('Next blunder'), 2000);
    });
    await close();
    await film();
    return errors;
  },

  /** Retry, and a move of one's own in Analysis. */
  async clips() {
    const { page, errors, close } = await openApp(PC, { player: PLAYER, saved });
    await page.addInitScript(POINTER);
    await summary(page);
    const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
    const ready = async () => {
      await review(page);
      await page.mouse.move(mouse.x, mouse.y);
    };
    await ready();
    const retry = await record(page, 'retry', async () => {
      await page.waitForTimeout(700);
      await press(page, button('Retry'), 1200);
      await press(page, button('Hint'), 1300);
      await drag(page, 'a1', 'd1');
      await page.waitForTimeout(2800);
    });

    await ready();
    const analysis = await record(page, 'analysis', async () => {
      await page.waitForTimeout(500);
      await press(page, page.getByRole('tab', { name: 'Analysis' }), 3000);
      await drag(page, 'e5', 'e8');
      await page.waitForTimeout(3500);
    });
    await close();
    await Promise.all([retry(), analysis()]);
    return errors;
  },

  async summary() {
    const { page, errors, close } = await openApp(PC, {
      player: PLAYER,
      saved,
      deviceScaleFactor: 1.5,
    });
    await summary(page);
    await save(page, 'summary');
    await close();
    return errors;
  },

  async progress() {
    const { page, errors, close } = await openApp(PC, {
      player: PLAYER,
      saved,
      storageState: await analysed(),
      deviceScaleFactor: 1.5,
    });
    await page.goto(`${URL_BASE}/progress`);
    await analyseAll(page);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    await save(page, 'progress');
    await close();
    return errors;
  },

  /** Three screens side by side. */
  async phone() {
    const { page, errors, close } = await openApp(
      { width: 393, height: 694 },
      { ...devices['iPhone 15'], player: PLAYER, saved, deviceScaleFactor: 2 },
    );
    await summary(page);
    const shots = [await page.screenshot()];
    await review(page);
    shots.push(await page.screenshot());
    await page.getByRole('button', { name: 'Analysis' }).click();
    await page.waitForTimeout(6000);
    shots.push(await page.screenshot());
    await close();

    const browser = await chromium.launch();
    const sheet = await browser.newPage({
      viewport: { width: 1275, height: 734 },
      deviceScaleFactor: 1.5,
    });
    const images = shots.map(
      (shot) =>
        `<img src="data:image/png;base64,${shot.toString('base64')}" style="width:393px;border-radius:18px">`,
    );
    await sheet.setContent(
      `<body style="margin:0;background:#1b1a18;display:flex;justify-content:space-evenly;align-items:center;height:100vh">${images.join('')}`,
    );
    await save(sheet, 'phone');
    await browser.close();
    return errors;
  },
};

const asked = process.argv.slice(2) as (keyof typeof parts)[];
for (const part of asked.length ? asked : (Object.keys(parts) as (keyof typeof parts)[]))
  console.log(part, (await parts[part]()).join('\n') || 'no errors');
