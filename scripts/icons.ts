/**
 * Makes the home-screen icons from apps/web/public/icon.svg, because phones do not take an SVG there.
 * Run it again when the logo changes: npx tsx scripts/icons.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const FOLDER = 'apps/web/public';
/**
 * iPhones and Android round the corners themselves, so those get the whole square, with the rook's share
 * of its width. Android may cut a maskable icon to the circle in its middle 80%.
 */
const ICONS = [
  { file: 'apple-touch-icon.png', size: 180, rook: 64 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'icon-maskable-512.png', size: 512, rook: 54 },
];

const svg = readFileSync(`${FOLDER}/icon.svg`, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, rook } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;display:grid">${svg}`);
  if (rook)
    await page.evaluate((rook) => {
      document.querySelector('#square')!.removeAttribute('rx');
      document.querySelector('#edge')!.remove();
      const piece = document.querySelector('#rook')!;
      for (const side of ['width', 'height']) piece.setAttribute(side, String(rook));
      for (const side of ['x', 'y']) piece.setAttribute(side, String((100 - rook) / 2));
    }, rook);
  await page.screenshot({ path: `${FOLDER}/${file}`, omitBackground: true });
}
await browser.close();
