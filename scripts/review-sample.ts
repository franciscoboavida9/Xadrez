/**
 * Picks the games to look up in chess.com's Game Review, so that our labels can be compared with
 * chess.com's: three per time class and 400-point rating band (0 to 2400+), from the broad set of
 * scripts/collect.ts, so every game is between other players. Games keep the broad set's fit/test
 * side: tune on "fit", check on "test".
 *
 * Writes to scripts/.cache, and copies to the folder given (the person collecting opens it there):
 *   review-games.html  numbered links to open one by one
 *   review-games.csv   the same games, for the analysis
 * Usage: npx tsx scripts/review-sample.ts [folder]
 */
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { broadGames, CACHE, hash, type LoadedGame } from './calibration';

const PER_CELL = 3;
/** Long enough to have labels to compare, short enough for the move list to fit on screen. */
const MOVES = { min: 20, max: 50 };

const band = (g: LoadedGame) =>
  Math.min(2400, 400 * Math.floor((g.game.white.rating + g.game.black.rating) / 2 / 400));
const fullMoves = (g: LoadedGame) => Math.ceil(g.parsed.moves.length / 2);

const cells = Map.groupBy(
  broadGames().filter((g) => fullMoves(g) >= MOVES.min && fullMoves(g) <= MOVES.max),
  (g) => `${g.game.time_class} ${band(g)}`,
);
const chosen = [...cells.entries()]
  .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  .flatMap(([, games]) => {
    const order = games.sort((a, b) => hash(a.uuid) - hash(b.uuid));
    // At least one test game in every cell, so the check covers every kind of game.
    const test = order.filter((g) => g.set === 'test').slice(0, 1);
    return [...test, ...order.filter((g) => !test.includes(g))].slice(0, PER_CELL);
  });

const rows = chosen.map((g, i) => ({
  no: i + 1,
  url: g.game.url,
  uuid: g.uuid,
  set: g.set,
  timeClass: g.game.time_class,
  band: band(g),
  white: `${g.game.white.username} (${g.game.white.rating})`,
  black: `${g.game.black.username} (${g.game.black.rating})`,
  moves: fullMoves(g),
}));
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const csv = [
  'no,url,uuid,set,time class,white,black,moves',
  ...rows.map((r) =>
    [r.no, r.url, r.uuid, r.set, r.timeClass, r.white, r.black, r.moves]
      .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
      .join(','),
  ),
].join('\r\n');
const html = `<!DOCTYPE html>
<meta charset="utf-8"><title>Games for chess.com Game Review</title>
<style>body{font:16px system-ui;margin:2em}td{padding:4px 10px}a:visited{color:#888}</style>
<h1>Games for chess.com Game Review</h1>
<p>Open each link, run Game Review, take the screenshots. Visited links turn grey.</p>
<table>${rows
  .map(
    (r) =>
      `<tr><td>${r.no}</td><td><a href="${r.url}" target="_blank">${escape(r.white)} vs ${escape(r.black)}</a></td><td>${r.timeClass}</td><td>${r.moves} moves</td></tr>`,
  )
  .join('\n')}</table>
`;
writeFileSync(`${CACHE}/review-games.csv`, csv + '\r\n');
writeFileSync(`${CACHE}/review-games.html`, html);
const folder = process.argv[2];
if (folder)
  for (const file of ['review-games.csv', 'review-games.html'])
    copyFileSync(`${CACHE}/${file}`, join(folder, file));

const count = (key: (r: (typeof rows)[number]) => string | number) =>
  Object.fromEntries([...Map.groupBy(rows, key)].map(([k, v]) => [k, v.length]));
console.log(
  `${rows.length} games`,
  count((r) => r.set),
  count((r) => r.timeClass),
);
console.log(
  'by rating',
  count((r) => r.band),
);
