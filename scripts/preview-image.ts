/**
 * Makes apps/web/public/preview.jpg, the picture of a shared link: the logo next to the review on a phone.
 * Run it again when the look changes, with `npm run dev` running: npx tsx scripts/preview-image.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { openApp, URL_BASE } from './browser';
import { game, PLAYER } from './demo-game';

const FOLDER = 'apps/web/public';
/** The move on the board, counted in half moves. */
const PLY = 20;

const app = await openApp(
  { width: 390, height: 844 },
  { player: PLAYER, saved: [game], deviceScaleFactor: 2, isMobile: true, hasTouch: true },
);
await app.page.goto(URL_BASE);
await app.page.locator(`a[href="/game/${game.uuid}"] .cl-outcome`).click();
await app.page.locator('[data-analysis="done"]').waitFor({ timeout: 60_000 });
await app.page.getByRole('button', { name: 'Start Review' }).click();
await app.page.getByTestId('move-list').getByRole('button').first().waitFor();
// The review opens at the first move.
for (let ply = 1; ply < PLY; ply++) await app.page.keyboard.press('ArrowRight');
await app.page.waitForTimeout(2500);
const phone = (await app.page.screenshot()).toString('base64');
await app.close();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>
  * { box-sizing: border-box; margin: 0 }
  body { height: 630px; overflow: hidden; background: #151f23; color: #ebf1f5; font-family: 'Segoe UI', system-ui, sans-serif }
  #name { position: absolute; left: 72px; height: 630px; display: flex; flex-direction: column; justify-content: center }
  #name > svg { width: 150px; height: 150px }
  h1 { margin: 34px 0 20px; font-size: 104px; line-height: 1; font-weight: 800; letter-spacing: -2px }
  p { color: #a2b7c2; font-size: 43px; line-height: 1.22; font-weight: 600 }
  #phone { position: absolute; right: 120px; top: 50px; width: 400px; height: 900px; overflow: hidden; border: 12px solid #0a0f11; border-radius: 46px; outline: 2px solid #394f5a; box-shadow: 0 20px 60px #000a }
  img { display: block; width: 100% }
</style>
<div id="name">${readFileSync(`${FOLDER}/icon.svg`, 'utf8')}<h1>Xadrez</h1><p>Free chess<br>game review</p></div>
<div id="phone"><img src="data:image/png;base64,${phone}"></div>`);
await page.waitForTimeout(300);
await page.screenshot({ path: `${FOLDER}/preview.jpg`, type: 'jpeg', quality: 88 });
await browser.close();
if (app.errors.length) console.log(app.errors.join('\n'));
