/**
 * Fits the Elo models on the fit games and prints their errors on the test games.
 *
 *   npx tsx scripts/fit-elo.ts old     the first 260 games, as a quick check (writes nothing)
 *   npx tsx scripts/fit-elo.ts         all 600 games; writes packages/core/src/elo/model.json
 *
 * Maia-3 does not need the engine, so it is fitted on all 600 games. The engine numbers come from
 * scripts/analyse.ts once that has done every game, and until then from the first 260 games.
 */
import { writeFileSync } from 'node:fs';
import {
  maiaFeatures,
  predict,
  reviewGame,
  roundElo,
  statsFeatures,
  TIME_CLASSES,
  type ByColor,
  type LinearModel,
  type MaiaResult,
  type PlayerStats,
  type TimeClass,
} from '../packages/core/src';
import { EVALS_FILE, MAIA_FILE, type Budget, type SavedEvals, type SavedMaia } from './analyse';
import { book, COLORS, mean, oldAnalyses, readLines, sampleGames, samples } from './calibration';
import { fitLinear, type Sample } from './regression';

interface Game {
  uuid: string;
  test: boolean;
  timeClass: TimeClass;
  ratings: ByColor<number>;
  /** Null for games the engine has not analysed yet. */
  stats: ByColor<PlayerStats> | null;
  maia: MaiaResult;
}

const split = new Map((await samples()).map((s) => [s.uuid, s.set]));
const oldGames = (): Game[] =>
  oldAnalyses().map((g) => ({ ...g, test: split.get(g.uuid) === 'test' }));

async function newGames(budget: Budget): Promise<Game[]> {
  const evals = new Map(
    readLines<SavedEvals>(EVALS_FILE).flatMap((e) => (e.budget === budget ? [[e.uuid, e]] : [])),
  );
  const maia = new Map(readLines<SavedMaia>(MAIA_FILE).map((m) => [m.uuid, m.maia]));
  const old = new Map(oldGames().map((g) => [g.uuid, g.stats]));
  const games = await sampleGames();
  const useOld = budget === 'fast' && evals.size < games.length;
  return games.flatMap(({ uuid, set, game, parsed }): Game[] => {
    const saved = evals.get(uuid);
    const curves = maia.get(uuid);
    if (!curves || (budget !== 'fast' && !saved)) return [];
    return [
      {
        uuid,
        test: set === 'test',
        timeClass: game.time_class as TimeClass,
        ratings: { white: game.white.rating, black: game.black.rating },
        stats: useOld
          ? (old.get(uuid) ?? null)
          : saved
            ? reviewGame(parsed, saved.evals, book).stats
            : null,
        maia: curves,
      },
    ];
  });
}

type Features = (game: Game, color: 'white' | 'black') => number[] | null;
const MODELS: Record<string, Features> = {
  'average of the time class': () => [],
  'engine numbers': (g, c) => g.stats && statsFeatures(g.stats[c]),
  'Maia-3': (g, c) => maiaFeatures(g.maia, c),
  'Maia-3 and engine numbers': (g, c) => {
    const maia = maiaFeatures(g.maia, c);
    return maia && g.stats && [...maia, ...statsFeatures(g.stats[c])];
  },
};
const toSamples = (games: Game[], features: Features): Sample[] =>
  games.flatMap((g) =>
    COLORS.flatMap((c): Sample[] => {
      const values = features(g, c);
      return values ? [{ timeClass: g.timeClass, target: g.ratings[c], features: values }] : [];
    }),
  );

const BANDS = [
  ['under 700', 0, 700],
  ['700-999', 700, 1000],
  ['1000-1299', 1000, 1300],
  ['1300 and up', 1300, Infinity],
] as const;

function report(games: Game[]): Record<string, LinearModel> {
  const fit = games.filter((g) => !g.test);
  const test = games.filter((g) => g.test);
  console.log(`Fitted on ${fit.length} games, tested on ${test.length} others.`);
  console.log('Average error in rating points on the test games:\n');
  const everyone = toSamples(test, () => []);
  type Group = [name: string, has: (s: Sample) => boolean];
  const groups: Group[] = [
    ['all', () => true],
    ...TIME_CLASSES.map((t): Group => [t, (s) => s.timeClass === t]),
    ...BANDS.map(([name, low, high]): Group => [name, (s) => s.target >= low && s.target < high]),
  ];
  console.log(
    `${''.padEnd(28)}${groups.map(([name]) => name.padStart(12)).join('')}${'rounded up'.padStart(12)}${'bias'.padStart(7)}${'players'.padStart(9)}`,
  );
  console.log(
    `${'players'.padEnd(28)}${groups.map(([, has]) => String(everyone.filter(has).length).padStart(12)).join('')}`,
  );
  const models: Record<string, LinearModel> = {};
  for (const [name, features] of Object.entries(MODELS)) {
    const model = (models[name] = fitLinear(toSamples(fit, features)));
    const unseen = toSamples(test, features);
    const guess = (s: Sample) => predict(model, s.features, s.timeClass);
    const error = (list: Sample[], round = (x: number) => x) =>
      list.length ? mean(list.map((s) => Math.abs(round(guess(s)) - s.target))).toFixed(0) : '-';
    const bias = mean(unseen.map((s) => roundElo(guess(s)) - s.target));
    console.log(
      `${name.padEnd(28)}${groups.map(([, has]) => error(unseen.filter(has)).padStart(12)).join('')}` +
        `${error(unseen, roundElo).padStart(12)}${bias.toFixed(0).padStart(7)}${String(unseen.length).padStart(9)}`,
    );
  }
  return models;
}

const tidy = ({ base, weights }: LinearModel): LinearModel => ({
  base: {
    bullet: Number(base.bullet.toFixed(1)),
    blitz: Number(base.blitz.toFixed(1)),
    rapid: Number(base.rapid.toFixed(1)),
  },
  weights: weights.map((w) => Number(w.toFixed(3))),
});

if (process.argv[2] === 'old') {
  report(oldGames());
} else {
  const games = await newGames('fast');
  const models = report(games);
  const shipped = { maia: tidy(models['Maia-3']!), stats: tidy(models['engine numbers']!) };
  writeFileSync('packages/core/src/elo/model.json', `${JSON.stringify(shipped, null, 2)}\n`);

  console.log('\nThe same games with other search budgets (average change of the shown Elo):');
  const fast = new Map(games.map((g) => [g.uuid, g]));
  for (const budget of ['phone', 'deep'] as const) {
    const pairs = (await newGames(budget)).flatMap((g) => {
      const other = fast.get(g.uuid);
      return other ? COLORS.map((c) => [g, other, c] as const) : [];
    });
    if (pairs.length === 0) continue;
    const change = (model: LinearModel, features: Features) => {
      const shown = (g: Game, c: 'white' | 'black') =>
        roundElo(predict(model, features(g, c)!, g.timeClass));
      const changes = pairs.map(([a, b, c]) => shown(a, c) - shown(b, c));
      return `${mean(changes.map(Math.abs)).toFixed(0)} (bias ${mean(changes).toFixed(0)})`;
    };
    console.log(
      `  ${budget} against fast, ${pairs.length} players: Maia-3 ${change(shipped.maia, MODELS['Maia-3']!)}, ` +
        `engine numbers ${change(shipped.stats, MODELS['engine numbers']!)}`,
    );
  }
}
