/**
 * Makes the home-screen icons from apps/web/public/icon.svg, because phones do not take an SVG there.
 * Run it again when the logo changes: npx tsx scripts/icons.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const FOLDER = 'apps/web/public';
const BACKGROUND = '#302e2b';
/** The rook's share of the width. Android may cut a maskable icon to the circle in its middle 80%. */
const ICONS = [
  { file: 'apple-touch-icon.png', size: 180, rook: 0.68 },
  { file: 'icon-192.png', size: 192, rook: 0.68 },
  { file: 'icon-512.png', size: 512, rook: 0.68 },
  { file: 'icon-maskable-512.png', size: 512, rook: 0.54 },
];

const svg = readFileSync(`${FOLDER}/icon.svg`).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, rook } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${BACKGROUND}">
      <img src="data:image/svg+xml;base64,${svg}" style="width:${rook * 100}vw">`,
  );
  await page.screenshot({ path: `${FOLDER}/${file}` });
}
await browser.close();
