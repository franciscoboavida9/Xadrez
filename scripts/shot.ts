/** Screenshots: tsx scripts/shot.ts <path> <file> [mobile] [css selector or text to click first]... */
import { openApp, URL_BASE } from './browser';

const [path = '', file = 'shot.png', size = 'desktop', ...clicks] = process.argv.slice(2);
const { page, errors, close } = await openApp(
  size === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
);
await page.goto(`${URL_BASE}/${path}`);
await page.waitForTimeout(1500);
for (const click of clicks) {
  await page.getByRole('button', { name: click }).first().click();
  await page.waitForTimeout(400);
}
await page.screenshot({ path: file, fullPage: size === 'mobile' });
console.log(file, errors.length ? errors : 'no errors');
await close();
