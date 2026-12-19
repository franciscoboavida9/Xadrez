/**
 * What the labels call a Blunder on the 600 calibration games, and why. Reads scripts/.cache only
 * (the Fast evaluations of analyse.ts), writes nothing. Usage: npx tsx scripts/blunders.ts
 *
 * Variants are measured by changing CONFIG in memory for one run of reviewGame, so they go through
 * the app's own code. The flatter curve cannot be set that way: for it, moves that reached the loss
 * ladder (Excellent to Blunder) are put on it again with the loss on CONFIG.accuracy.slope's curve.
 */
import {
  CLASSIFICATIONS,
  CONFIG,
  formatScore,
  moveLoss,
  nodesFor,
  reviewGame,
  searchKey,
  STOCKFISH_BUILD,
  type Classification,
  type Color,
  type MoveReview,
  type ParsedMove,
  type PositionEval,
  type Score,
} from '../packages/core/src';
import { savedEvals } from './analyse';
import { book, COLORS, sampleGames, type LoadedGame } from './calibration';

type Mutable<T> = T extends number ? number : { -readonly [K in keyof T]: Mutable<T[K]> };
const config = CONFIG as Mutable<typeof CONFIG>;

/** Runs `run` with some settings changed, then puts them back. */
function withConfig<T>(change: (c: typeof config) => void, run: () => T): T {
  const saved = JSON.stringify(config);
  change(config);
  try {
    return run();
  } finally {
    const old = JSON.parse(saved) as typeof config;
    config.allowsMate.within = old.allowsMate.within;
    config.loss.mistake = old.loss.mistake;
  }
}

// A copy of classify.ts's allowsMate, which is not exported. Checked below against the labels.
const isMate = (score: Score, winner: Color) => score.kind === 'mate' && score.winner === winner;
function allowsMate(move: ParsedMove, before: PositionEval, after: PositionEval) {
  const [best, second] = before.lines;
  const opponent: Color = move.color === 'white' ? 'black' : 'white';
  const s = after.lines[0].score;
  return (
    best.pv[0] !== move.uci &&
    s.kind === 'mate' &&
    s.winner === opponent &&
    s.moves > 0 &&
    s.moves <= CONFIG.allowsMate.within &&
    !isMate(best.score, opponent) &&
    !(second && isMate(second.score, opponent))
  );
}

interface Row {
  g: LoadedGame;
  move: ParsedMove;
  before: PositionEval;
  after: PositionEval;
  now: MoveReview;
  noMate: Classification;
  border25: Classification;
  border30: Classification;
  flat: Classification;
  intoMate: boolean;
  rating: number;
}

const search = searchKey(STOCKFISH_BUILD, nodesFor('fast'));
const saved = savedEvals('fast');
const games = await sampleGames();
const rows: Row[] = [];
const players: { g: LoadedGame; color: Color; rating: number; moves: Row[] }[] = [];
let skipped = 0;
for (const g of games) {
  const entry = saved.get(g.uuid);
  if (!entry || entry.search !== search) {
    skipped++;
    continue;
  }
  const { evals } = entry;
  const review = () => reviewGame(g.parsed, evals, book).moves;
  const now = review();
  const noMate = withConfig((c) => (c.allowsMate.within = 0), review);
  const b25 = withConfig((c) => (c.loss.mistake = 0.25), review);
  const b30 = withConfig((c) => (c.loss.mistake = 0.3), review);
  const gameRows = g.parsed.moves.map((move, i): Row => {
    const [before, after] = [evals[i]!, evals[i + 1]!];
    let flat = now[i]!.classification;
    if (['excellent', 'good', 'inaccuracy', 'mistake', 'blunder'].includes(flat)) {
      const loss = moveLoss(move, before, after, CONFIG.accuracy.slope);
      const l = CONFIG.loss;
      flat = allowsMate(move, before, after)
        ? 'blunder'
        : loss <= l.excellent
          ? 'excellent'
          : loss <= l.good
            ? 'good'
            : loss <= l.inaccuracy
              ? 'inaccuracy'
              : loss <= l.mistake
                ? 'mistake'
                : 'blunder';
    }
    return {
      g,
      move,
      before,
      after,
      now: now[i]!,
      noMate: noMate[i]!.classification,
      border25: b25[i]!.classification,
      border30: b30[i]!.classification,
      flat,
      intoMate: now[i]!.classification !== 'book' && allowsMate(move, before, after),
      rating: g.game[move.color].rating,
    };
  });
  rows.push(...gameRows);
  for (const color of COLORS)
    players.push({
      g,
      color,
      rating: g.game[color].rating,
      moves: gameRows.filter((r) => r.move.color === color),
    });
}

const pct = (n: number, of: number) => `${((100 * n) / of).toFixed(1)}%`;
const line = (cells: (string | number)[], widths: number[]) =>
  console.log(cells.map((c, i) => String(c).padStart(widths[i] ?? 8)).join(''));
const count = <T>(items: T[], test: (x: T) => boolean) => items.filter(test).length;

console.log(
  `Games: ${games.length}, with Fast evals for search ${search}: ${games.length - skipped}`,
);
const isBlunder = (r: Row) => r.now.classification === 'blunder';
const mateRows = rows.filter((r) => r.intoMate);
console.log(
  `Check: moves that allow mate in <= ${CONFIG.allowsMate.within}: ${mateRows.length} (CALIBRATION.md: 280), ` +
    `all Blunders: ${mateRows.every(isBlunder)}`,
);

// 1. Labels per player-game.
const BANDS: [string, (r: number) => boolean][] = [
  ['<600', (r) => r < 600],
  ['600-999', (r) => r >= 600 && r < 1000],
  ['1000-1299', (r) => r >= 1000 && r < 1300],
  ['1300+', (r) => r >= 1300],
];
const groups: [string, typeof players][] = [
  ['all', players],
  ...BANDS.map(([n, f]): [string, typeof players] => [n, players.filter((p) => f(p.rating))]),
  ...['bullet', 'blitz', 'rapid'].map((t): [string, typeof players] => [
    t,
    players.filter((p) => p.g.game.time_class === t),
  ]),
];
const labels = CLASSIFICATIONS;
console.log('\n1. Mean count per player-game; Blunders per 40 moves (all moves, book included)');
const W1 = [10, 6, ...labels.map(() => 7), 8, 9];
line(['group', 'n', ...labels.map((l) => l.slice(0, 6)), 'moves', 'B/40'], W1);
for (const [name, ps] of groups) {
  const moves = ps.flatMap((p) => p.moves);
  line(
    [
      name,
      ps.length,
      ...labels.map((l) =>
        (count(moves, (r) => r.now.classification === l) / ps.length).toFixed(2),
      ),
      (moves.length / ps.length).toFixed(1),
      ((40 * count(moves, isBlunder)) / moves.length).toFixed(2),
    ],
    W1,
  );
}

// 2. Causes.
const blunders = rows.filter(isBlunder);
const byLoss = blunders.filter((r) => !r.intoMate);
console.log(
  `\n2. Blunders: ${blunders.length}. (a) allowsMate rule: ${mateRows.length} (${pct(mateRows.length, blunders.length)}); ` +
    `(b) loss > ${CONFIG.loss.mistake}: ${byLoss.length} (${pct(byLoss.length, blunders.length)}); ` +
    `other: ${blunders.length - mateRows.length - count(byLoss, (r) => r.now.loss > CONFIG.loss.mistake)}`,
);
type Bucket = [string, (r: Row) => boolean];
const winBuckets: Bucket[] = [
  ['already lost (before < 35)', (r) => r.now.winBefore < 35],
  ['balanced (35-65 before)', (r) => r.now.winBefore >= 35 && r.now.winBefore <= 65],
  ['winning (before > 65)', (r) => r.now.winBefore > 65],
  ['  of which still winning after (> 65)', (r) => r.now.winBefore > 65 && r.now.winAfter > 65],
];
const lossBuckets: Bucket[] = [
  ['0.20-0.25', (r) => r.now.loss <= 0.25],
  ['0.25-0.30', (r) => r.now.loss > 0.25 && r.now.loss <= 0.3],
  ['0.30-0.40', (r) => r.now.loss > 0.3 && r.now.loss <= 0.4],
  ['0.40+', (r) => r.now.loss > 0.4],
];
const table = (title: string, of: Row[], buckets: Bucket[]) => {
  console.log(`${title} (${of.length})`);
  for (const [name, f] of buckets)
    line([name, count(of, f), pct(count(of, f), of.length)], [40, 6, 8]);
};
table('(b) by win chance before -> after', byLoss, winBuckets);
table('(b) by loss in expected points', byLoss, lossBuckets);
console.log('(b) loss buckets by win chance before:');
line(['', ...lossBuckets.map(([n]) => n)], [28, 11, 11, 11, 11]);
for (const [name, f] of winBuckets.slice(0, 3)) {
  const of = byLoss.filter(f);
  line([name.slice(0, 26), ...lossBuckets.map(([, b]) => count(of, b))], [28, 11, 11, 11, 11]);
}

// 3. allowsMate Blunders.
console.log(`\n3. allowsMate Blunders (${mateRows.length})`);
for (const [name, f] of [
  ['win chance before < 10', (r: Row) => r.now.winBefore < 10],
  ['win chance before < 35', (r: Row) => r.now.winBefore < 35],
  ['win chance before >= 35', (r: Row) => r.now.winBefore >= 35],
] as const)
  line([name, count(mateRows, f), pct(count(mateRows, f), mateRows.length)], [40, 6, 8]);
console.log('Label without the rule, by win chance before:');
const W3 = [12, 7, 7, 7, 7];
line(['label', 'all', '<10', '10-35', '>=35'], W3);
for (const l of labels) {
  const of = mateRows.filter((r) => r.noMate === l);
  if (of.length)
    line(
      [
        l,
        of.length,
        count(of, (r) => r.now.winBefore < 10),
        count(of, (r) => r.now.winBefore >= 10 && r.now.winBefore < 35),
        count(of, (r) => r.now.winBefore >= 35),
      ],
      W3,
    );
}

// 4. Sensitivity.
console.log('\n4. Blunders under variants (all moves)');
const variant = (name: string, label: (r: Row) => Classification) => {
  const n = count(rows, (r) => label(r) === 'blunder');
  const lost = count(blunders, (r) => label(r) !== 'blunder');
  const gained = count(rows, (r) => !isBlunder(r) && label(r) === 'blunder');
  const moves = rows.length;
  line(
    [name, n, n - blunders.length, lost, gained, ((40 * n) / moves).toFixed(2)],
    [46, 7, 7, 7, 7, 7],
  );
};
line(['variant', 'count', 'diff', 'lost', 'new', 'B/40'], [46, 7, 7, 7, 7, 7]);
variant('now', (r) => r.now.classification);
variant('border 0.25', (r) => r.border25);
variant('border 0.30', (r) => r.border30);
variant(`flatter curve (slope ${CONFIG.accuracy.slope})`, (r) => r.flat);
variant('allowsMate only if win before >= 35', (r) =>
  r.intoMate && r.now.winBefore < 35 ? r.noMate : r.now.classification,
);
variant('no allowsMate rule', (r) => r.noMate);
console.log('Where the Blunders that change go:');
for (const [name, f] of [
  ['border 0.25', (r: Row) => r.border25],
  ['border 0.30', (r: Row) => r.border30],
  ['flatter curve', (r: Row) => r.flat],
  [
    'allowsMate >= 35',
    (r: Row) => (r.intoMate && r.now.winBefore < 35 ? r.noMate : r.now.classification),
  ],
] as const) {
  const moved = new Map<string, number>();
  for (const r of blunders) if (f(r) !== 'blunder') moved.set(f(r), (moved.get(f(r)) ?? 0) + 1);
  const gainedFrom = new Map<string, number>();
  for (const r of rows)
    if (!isBlunder(r) && f(r) === 'blunder')
      gainedFrom.set(r.now.classification, (gainedFrom.get(r.now.classification) ?? 0) + 1);
  console.log(
    `  ${name}: to ${JSON.stringify(Object.fromEntries(moved))}; new from ${JSON.stringify(Object.fromEntries(gainedFrom))}`,
  );
}

// 5. Examples.
console.log('\n5. Examples (first 5 in game order)');
const show = (title: string, of: Row[]) => {
  console.log(`${title} (${of.length})`);
  for (const r of of.slice(0, 5))
    console.log(
      `  ${r.g.game.url} ${r.move.moveNumber}${r.move.color === 'white' ? '.' : '...'}${r.move.san} ` +
        `(${r.move.color}, ${r.rating}, ${r.g.game.time_class}) ${formatScore(r.before.lines[0].score)} -> ` +
        `${formatScore(r.after.lines[0].score)}, win ${r.now.winBefore.toFixed(0)} -> ${r.now.winAfter.toFixed(0)}, ` +
        `loss ${r.now.loss.toFixed(3)}; without rule: ${r.noMate}, flat: ${r.flat}`,
    );
};
show(
  '(a) allowsMate, win before < 10',
  mateRows.filter((r) => r.now.winBefore < 10),
);
show(
  '(a) allowsMate, 10-35',
  mateRows.filter((r) => r.now.winBefore >= 10 && r.now.winBefore < 35),
);
show(
  '(a) allowsMate, >= 35',
  mateRows.filter((r) => r.now.winBefore >= 35),
);
for (const [name, f] of winBuckets) show(`(b) ${name.trim()}`, byLoss.filter(f));
show(
  '(b) just over the border, 0.20-0.25',
  byLoss.filter((r) => r.now.loss <= 0.25),
);
