/**
 * Fits the Elo models on the games from scripts/analyse.ts and writes them to the core package.
 * The errors it prints are for games the fit has not seen. Usage: npx tsx scripts/fit.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  maiaFeatures,
  predict,
  statsFeatures,
  TIME_CLASSES,
  type ByColor,
  type LinearModel,
  type MaiaResult,
  type PlayerStats,
  type TimeClass,
} from '../packages/core/src';

interface Analysed {
  timeClass: TimeClass;
  ratings: ByColor<number>;
  stats: ByColor<PlayerStats>;
  chesscom: ByColor<number> | null;
  maia: MaiaResult;
}
interface Sample {
  game: number;
  timeClass: TimeClass;
  rating: number;
  features: number[];
}

const games = readFileSync('scripts/.cache/analysed.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as Analysed);
const COLORS = ['white', 'black'] as const;
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Solves a * x = b by elimination. `a` is symmetric and positive definite. */
function solve(a: number[][], b: number[]): number[] {
  const rows = a.map((row, i) => [...row, b[i]!]);
  const n = rows.length;
  for (let i = 0; i < n; i++)
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const factor = rows[r]![i]! / rows[i]![i]!;
      for (let c = i; c <= n; c++) rows[r]![c]! -= factor * rows[i]![c]!;
    }
  return rows.map((row, i) => row[n]! / row[i]!);
}

/** Linear regression with a light penalty on the weights, on standardised features. */
function fit(samples: Sample[]): LinearModel {
  const size = samples[0]!.features.length;
  const column = (i: number) => samples.map((s) => s.features[i]!);
  const means = Array.from({ length: size }, (_, i) => average(column(i)));
  const spreads = means.map((m, i) => Math.sqrt(average(column(i).map((v) => (v - m) ** 2))) || 1);
  const rows = samples.map((s) => [
    ...TIME_CLASSES.map((t) => Number(t === s.timeClass)),
    ...s.features.map((v, i) => (v - means[i]!) / spreads[i]!),
  ]);
  const width = TIME_CLASSES.length + size;
  const a = Array.from({ length: width }, (_, i) =>
    Array.from({ length: width }, (_, j) => {
      const sum = rows.reduce((total, row) => total + row[i]! * row[j]!, 0);
      return i === j ? sum + (i < TIME_CLASSES.length ? 1e-6 : 3) : sum;
    }),
  );
  const b = Array.from({ length: width }, (_, i) =>
    rows.reduce((total, row, r) => total + row[i]! * samples[r]!.rating, 0),
  );
  const solution = solve(a, b);
  const weights = solution.slice(TIME_CLASSES.length).map((w, i) => w / spreads[i]!);
  const offset = weights.reduce((sum, w, i) => sum + w * means[i]!, 0);
  const [bullet, blitz, rapid] = solution.map((base) => base - offset) as [number, number, number];
  return { base: { bullet, blitz, rapid }, weights };
}

const FOLDS = 10;
/** Average error per time control on held-out games; both players of a game stay together. */
function heldOut(samples: Sample[]): Map<string, number> {
  const errors = new Map<string, number[]>();
  for (let fold = 0; fold < FOLDS; fold++) {
    const model = fit(samples.filter((s) => s.game % FOLDS !== fold));
    for (const s of samples.filter((s) => s.game % FOLDS === fold)) {
      const error = Math.abs(predict(model, s.features, s.timeClass) - s.rating);
      for (const key of ['all', s.timeClass]) errors.set(key, [...(errors.get(key) ?? []), error]);
    }
  }
  return new Map([...errors].map(([key, values]) => [key, average(values)]));
}

function samplesFrom(features: (game: Analysed, color: 'white' | 'black') => number[] | null) {
  return games.flatMap((game, index) =>
    COLORS.flatMap((color): Sample[] => {
      const values = features(game, color);
      return values
        ? [
            {
              game: index,
              timeClass: game.timeClass,
              rating: game.ratings[color],
              features: values,
            },
          ]
        : [];
    }),
  );
}

const maia = samplesFrom((game, color) => maiaFeatures(game.maia, color));
const stats = samplesFrom((game, color) => statsFeatures(game.stats[color]));
const nothing = samplesFrom(() => []);
console.log(`${games.length} games, ${maia.length} players. Average error on unseen games:`);
for (const [label, samples] of [
  ['guessing the average', nothing],
  ['engine numbers only', stats],
  ['Maia', maia],
] as const) {
  const errors = heldOut(samples);
  const parts = ['all', ...TIME_CLASSES].map((key) => `${key} ${errors.get(key)?.toFixed(0)}`);
  console.log(`  ${label.padEnd(22)} ${parts.join(', ')}`);
}

const pairs = games.flatMap((game) =>
  game.chesscom ? COLORS.map((c) => [game.stats[c].accuracy, game.chesscom![c]] as const) : [],
);
const [ours, theirs] = [pairs.map((p) => p[0]), pairs.map((p) => p[1])];
const [mx, my] = [average(ours), average(theirs)];
const covariance = average(pairs.map(([x, y]) => (x - mx) * (y - my)));
const deviation = (values: number[], mean: number) =>
  Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
console.log(
  `Accuracy against chess.com (${pairs.length} players): ours ${mx.toFixed(1)}, theirs ${my.toFixed(1)}, ` +
    `average difference ${average(pairs.map(([x, y]) => Math.abs(x - y))).toFixed(1)}, ` +
    `correlation ${(covariance / (deviation(ours, mx) * deviation(theirs, my))).toFixed(2)}`,
);

const round = ({ base, weights }: LinearModel): LinearModel => ({
  base: {
    bullet: Number(base.bullet.toFixed(1)),
    blitz: Number(base.blitz.toFixed(1)),
    rapid: Number(base.rapid.toFixed(1)),
  },
  weights: weights.map((w) => Number(w.toFixed(3))),
});
writeFileSync(
  'packages/core/src/elo/model.json',
  `${JSON.stringify({ maia: round(fit(maia)), stats: round(fit(stats)) }, null, 2)}\n`,
);
