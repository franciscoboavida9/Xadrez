/**
 * Times one game's analysis in a real browser for several builds or engine counts, taking turns so
 * that a laptop that gets warm slows all of them down equally. Run it on mains power with nothing
 * else running. Usage:
 *   npx tsx scripts/compare-builds.ts <rounds> <name>=<app url>[,engines=n] ...
 * Engine counts are set by what the browser says about its cores, so the app's own limits apply.
 */
import { parsePgn } from '../packages/core/src';
import { openApp } from './browser';
import { mean } from './calibration';
import { allGames, PLAYER } from './games';

const rounds = Number(process.argv[2]);
const variants = process.argv.slice(3).map((text) => {
  const [, name, url, engines] = /^([^=]+)=([^,]+)(?:,engines=(\d+))?$/.exec(text)!;
  return { name: name!, url: url!, engines: engines ? Number(engines) : null };
});
const sample = (await allGames()).find(
  (g) =>
    g.time_class === 'blitz' && g.end_time > 1_790_000_000 && parsePgn(g.pgn!).moves.length === 80,
)!;

interface Times {
  /** A label and an accuracy for every move on screen, final or not. */
  whole: number;
  review: number;
  elo: number;
}
async function run({ url, engines }: (typeof variants)[number]): Promise<Times> {
  const { page, close } = await openApp();
  if (engines)
    await page.addInitScript((count) => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: count + 1 });
      Object.defineProperty(navigator, 'deviceMemory', { value: 8 });
    }, engines);
  await page.addInitScript(
    (value) => localStorage.setItem('chess-review-settings', value),
    JSON.stringify({ username: PLAYER, strength: 'fast' }),
  );
  const link = page.locator(`a[href="/game/${sample.uuid}"]`);
  await page.goto(url);
  await page.getByText(/checked at/).waitFor();
  while (!(await link.count())) {
    await page.getByRole('button', { name: 'Load more' }).click();
    await page.waitForTimeout(200);
  }
  // The engines and the rating model are ready by then, as when a person looks at the list first.
  await page.waitForTimeout(4000);
  const start = Date.now();
  await link.click();
  const at = async (selector: string) => {
    await page.locator(selector).first().waitFor({ timeout: 120_000 });
    return (Date.now() - start) / 1000;
  };
  const [whole, review, elo] = await Promise.all([
    at('[data-whole="true"], [data-provisional="false"]'),
    at('[data-provisional="false"]'),
    at('.cl-row:has-text("Estimated Elo") .cl-box:has-text("0")'),
  ]);
  await close();
  return { whole, review, elo };
}

// The first run finds a cool laptop and would flatter its build by up to 10%, so it does not count.
await run(variants[0]!);
const times = new Map(variants.map((v) => [v.name, [] as Times[]]));
for (let round = 0; round < rounds; round++)
  for (const variant of round % 2 ? [...variants].reverse() : variants)
    times.get(variant.name)!.push(await run(variant));
const first = times.get(variants[0]!.name)!;
for (const [name, list] of times)
  console.log(
    name.padEnd(16) +
      (['whole', 'review', 'elo'] as const)
        .map((what) => {
          const values = list.map((t) => t[what]);
          // Paired by round: each run against the first variant's run next to it.
          const ratio = mean(values.map((v, i) => v / first[i]![what]));
          return `${what} ${mean(values).toFixed(2)} s (${Math.min(...values).toFixed(2)}-${Math.max(...values).toFixed(2)}), ${ratio.toFixed(2)}x`;
        })
        .join('   '),
  );
process.exit(0);
