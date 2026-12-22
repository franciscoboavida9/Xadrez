/**
 * Screenshots of a real game: tsx scripts/shot.ts <file> [desktop|laptop|mobile] [game id] [button]...
 * Without a game id, or with "-", it shows the game list. Buttons are clicked in order first.
 */
import { linkTo, openApp, URL_BASE } from './browser';

const SIZES = {
  desktop: { width: 1440, height: 1000 },
  laptop: { width: 1366, height: 768 },
  mobile: { width: 390, height: 844 },
};
const [file = 'shot.png', size = 'desktop', id = '-', ...clicks] = process.argv.slice(2);
const { page, errors, close } = await openApp(SIZES[size as keyof typeof SIZES]);
await page.goto(URL_BASE);
await page.getByText(/checked at/).waitFor();
if (id !== '-') {
  await (await linkTo(page, id)).click();
  await page.locator('[data-analysis="done"]').waitFor({ timeout: 120_000 });
}
for (const name of clicks) {
  await page.getByRole('button', { name }).first().click();
  await page.waitForTimeout(400);
}
await page.waitForTimeout(600);
await page.screenshot({ path: file, fullPage: size === 'mobile' && id !== '-' });
console.log(file, errors.length ? errors : 'no errors');
await close();
