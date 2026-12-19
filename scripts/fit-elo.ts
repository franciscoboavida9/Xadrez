/**
 * Fits the Elo formulas and prints their errors on test games they were not fitted on.
 *
 *   npx tsx scripts/fit-elo.ts         writes packages/core/src/elo/model.json
 *
 * Two sets of games: the first 600 (one account and its opponents, nearly all under 1500) and the
 * broad set of scripts/collect.ts (every player once, an even spread over time classes and ratings
 * up to 2400 and more). The formulas are fitted on the fit games of both and tested on the test
 * games of each, and on 300 more games of the account. The rating model's curves come from
 * `analyse.ts maia` (the 3 old ratings) and `maia-fine`, the engine numbers for the fallback from
 * `analyse.ts fast`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  eloFeatures,
  MAIA_GRID,
  predictBlended,
  reviewGame,
  statsFeatures,
  TIME_CLASSES,
  type BlendedModel,
  type ByColor,
  type EloFeatures,
  type Color,
  type LinearModel,
  type MaiaResult,
  type ParsedGame,
  type PlayerStats,
  type TimeClass,
} from '../packages/core/src';
import {
  FINE_GRID,
  MAIA_FILE,
  MAIA_FINE_FILE,
  OLD_GRID,
  savedEvals,
  type SavedMaia,
} from './analyse';
import {
  book,
  broadGames,
  COLORS,
  mean,
  ownGames,
  readLines,
  sampleGames,
  type LoadedGame,
} from './calibration';
import { PLAYER } from './games';
import { fitLinear, type Sample } from './regression';

/**
 * How much more a game of the first set counts when fitting: the app's users look like it. More
 * weight helps players near the account's rating and costs players far from it; 15 was chosen by
 * cross-validation on the fit games, see CALIBRATION.md. FIRST_WEIGHT=n in the environment tries
 * another.
 */
const FIRST_WEIGHT = Number(process.env['FIRST_WEIGHT'] ?? 15);

/** The same for the formula that takes over for strong players (CONFIG.elo.blend). */
const STRONG_FIRST_WEIGHT = 2;

interface Game {
  uuid: string;
  set: 'first' | 'broad' | 'own';
  test: boolean;
  timeClass: TimeClass;
  ratings: ByColor<number>;
  /** Whether the colour is the account the first and own sets come from. */
  account: ByColor<boolean>;
  parsed: ParsedGame;
  /** Null for games the engine has not analysed. */
  stats: ByColor<PlayerStats> | null;
  /** The rating model at MAIA_GRID. */
  maia: MaiaResult;
  /** The rating model at the three ratings the app used before, for comparison. */
  old: MaiaResult | null;
}

function toGames(loaded: LoadedGame[], set: Game['set']): Game[] {
  const evals = savedEvals('fast');
  const fine = new Map(readLines<SavedMaia>(MAIA_FINE_FILE).map((m) => [m.uuid, m.maia]));
  const old = new Map(readLines<SavedMaia>(MAIA_FILE).map((m) => [m.uuid, m.maia]));
  return loaded.flatMap(({ uuid, set: side, game, parsed }): Game[] => {
    const curves = fine.get(uuid);
    if (!curves) return [];
    const maia = atAppGrid(curves);
    const saved = evals.get(uuid);
    const mine = (name: string) => set !== 'broad' && name.toLowerCase() === PLAYER;
    return [
      {
        uuid,
        set,
        test: side === 'test',
        timeClass: game.time_class as TimeClass,
        ratings: { white: game.white.rating, black: game.black.rating },
        account: { white: mine(game.white.username), black: mine(game.black.username) },
        parsed,
        stats: saved ? reviewGame(parsed, saved.evals, book).stats : null,
        maia,
        old: old.get(uuid) ?? null,
      },
    ];
  });
}

/** The app before 19 December: a parabola through three ratings, the player's own moves only. */
function oldFeatures(maia: MaiaResult, color: Color): number[] | null {
  const curve = maia.curves[color];
  if (!curve) return null;
  const [low = 0, middle = 0, high = 0] = curve;
  const [lowest, centre, highest] = OLD_GRID as [number, number, number];
  const slope = (middle - low) / (centre - lowest);
  const bend = ((high - middle) / (highest - centre) - slope) / (highest - lowest);
  const at = (elo: number) => low + slope * (elo - lowest) + bend * (elo - lowest) * (elo - centre);
  const ratings = Array.from({ length: (highest - lowest) / 25 + 1 }, (_, i) => lowest + i * 25);
  const top = Math.max(...ratings.map(at));
  const weights = ratings.map((r) => Math.exp(((at(r) - top) * maia.moves[color]) / 2));
  const total = weights.reduce((a, b) => a + b, 0);
  const rating = weights.reduce((sum, w, i) => sum + w * ratings[i]!, 0) / total;
  return [rating / 100, middle - low, high - middle, middle];
}

/** The saved curves (at FINE_GRID) at the ratings the app asks (MAIA_GRID). */
function atAppGrid(maia: MaiaResult): MaiaResult {
  const at = MAIA_GRID.map((rating) => FINE_GRID.indexOf(rating));
  if (at.includes(-1)) throw new Error('MAIA_GRID must be part of FINE_GRID in scripts/analyse.ts');
  const pick = (curve: number[] | null) => curve && at.map((i) => curve[i]!);
  return {
    moves: maia.moves,
    curves: { white: pick(maia.curves.white), black: pick(maia.curves.black) },
  };
}

type Features = (game: Game, color: Color) => number[] | null;
interface Candidate {
  features: Features;
  /** How much a fit game counts. */
  weight?: (game: Game) => number;
  /** Fitted a second time with STRONG_FIRST_WEIGHT, and blended as the app does. */
  blended?: boolean;
  /** The formula is fitted to the median, not the mean. */
  absolute?: boolean;
  /** Fixed instead of fitted, and rounded up as the app did. */
  fixed?: LinearModel;
  /** Not fitted: tested with the formula of this other candidate. */
  formulaOf?: string;
}
/** The values for the formula of `kind` only, so that every row of a fit has the same length. */
const featuresOf =
  (kind: EloFeatures['kind']): Features =>
  (g, c) => {
    const features = eloFeatures(g.maia, g.parsed, c, kind === 'paired');
    return features?.kind === kind ? features.values : null;
  };
const paired = featuresOf('paired');
const alone = featuresOf('alone');
/** The game as a pasted PGN without clock times would give it. */
const withoutClocks = (g: Game): Game => ({
  ...g,
  parsed: {
    ...g.parsed,
    moves: g.parsed.moves.map((m) => ({ ...m, clock: null, timeSpent: null })),
  },
});
const firstMore = (g: Game) => (g.set === 'first' ? FIRST_WEIGHT : 1);
const firstLess = (g: Game) => (g.set === 'first' ? STRONG_FIRST_WEIGHT : 1);

function candidates(): Record<string, Candidate> {
  const file = 'scripts/.cache/model-main.json';
  const before = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as { maia: LinearModel })
    : null;
  const list: Record<string, Candidate> = {};
  if (before)
    list['the app before (rounded up)'] = {
      features: (g, c) => g.old && oldFeatures(g.old, c),
      fixed: before.maia,
    };
  return {
    ...list,
    'average of the time class': { features: () => [] },
    'engine numbers (fallback)': {
      features: (g, c) => g.stats && statsFeatures(g.stats[c]),
      weight: firstMore,
    },
    'own moves only': { features: alone, weight: firstMore, absolute: true },
    'own moves only, blended': {
      features: alone,
      weight: firstMore,
      absolute: true,
      blended: true,
    },
    'both players, unweighted': { features: paired, absolute: true },
    'both players, not blended': { features: paired, weight: firstMore, absolute: true },
    'both players': { features: paired, weight: firstMore, absolute: true, blended: true },
    'both players, clocks unknown': {
      features: (g, c) => paired(withoutClocks(g), c),
      formulaOf: 'both players',
    },
    'own moves, clocks unknown': {
      features: (g, c) => alone(withoutClocks(g), c),
      formulaOf: 'own moves only',
    },
  };
}

interface Row extends Sample {
  key: string;
  game: Game;
  color: Color;
}
const toRows = (games: Game[], { features, weight }: Candidate): Row[] =>
  games.flatMap((game) =>
    COLORS.flatMap((color): Row[] => {
      const values = features(game, color);
      if (!values) return [];
      return [
        {
          key: `${game.uuid}|${color}`,
          game,
          color,
          timeClass: game.timeClass,
          target: game.ratings[color],
          features: values,
          weight: weight?.(game) ?? 1,
        },
      ];
    }),
  );

const up = (x: number) => Math.ceil(x / 50 - 1e-6) * 50;
const nearest = (x: number) => Math.round(x / 50) * 50;
const BANDS = [
  ['<700', 0, 700],
  ['700-999', 700, 1000],
  ['1000-1299', 1000, 1300],
  ['1300-1699', 1300, 1700],
  ['1700-2099', 1700, 2100],
  ['2100+', 2100, Infinity],
] as const;

/** Mean paired difference in error, with a 95% range from resampling whole games. */
function against(errors: Map<string, number>, baseline: Map<string, number>): string {
  const byGame = new Map<string, number[]>();
  for (const [key, e] of errors) {
    const b = baseline.get(key);
    if (b === undefined) continue;
    const game = key.split('|')[0]!;
    byGame.set(game, [...(byGame.get(game) ?? []), e - b]);
  }
  const games = [...byGame.values()];
  if (games.length === 0) return '';
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const draws = Array.from({ length: 2000 }, () =>
    mean(
      Array.from(
        { length: games.length },
        () => games[Math.floor(random() * games.length)]!,
      ).flat(),
    ),
  ).sort((a, b) => a - b);
  const sign = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(0)}`;
  return `${sign(mean(games.flat()))} [${sign(draws[50]!)}, ${sign(draws[1949]!)}]`;
}

function report(games: Game[]): Record<string, BlendedModel> {
  const fit = games.filter((g) => !g.test);
  const all = candidates();
  const models: Record<string, BlendedModel> = {};
  // Candidates share fits: a fit is slow, and the same inputs and weights give the same formula.
  const fits: [Features, Candidate['weight'], Candidate['absolute'], LinearModel][] = [];
  const fitOnce = ({ features, absolute }: Candidate, weight: Candidate['weight']) => {
    const known = fits.find(([f, w, a]) => f === features && w === weight && a === absolute);
    if (known) return known[3];
    const model = fitLinear(toRows(fit, { features, weight }), { absolute });
    fits.push([features, weight, absolute, model]);
    return model;
  };
  for (const [name, candidate] of Object.entries(all))
    if (!candidate.formulaOf) {
      const main = candidate.fixed ?? fitOnce(candidate, candidate.weight);
      models[name] = { main, strong: candidate.blended ? fitOnce(candidate, firstLess) : main };
    }
  for (const [name, { formulaOf }] of Object.entries(all))
    if (formulaOf) models[name] = models[formulaOf]!;
  const first = fit.filter((g) => g.set === 'first').length;
  console.log(
    `Fitted on ${fit.length} games: ${first} of the first set (counted ${FIRST_WEIGHT}x unless ` +
      `"unweighted"), ${fit.length - first} broad.`,
  );
  const baselineName = Object.keys(all).find((n) => all[n]!.fixed);

  for (const set of ['first', 'broad', 'own'] as const) {
    const test = games.filter((g) => g.test && g.set === set);
    if (test.length === 0) continue;
    type Group = [name: string, has: (r: Row) => boolean];
    const groups: Group[] = [
      ['all', () => true],
      ...TIME_CLASSES.map((t): Group => [t, (r) => r.timeClass === t]),
      ...BANDS.map(([name, low, high]): Group => [name, (r) => r.target >= low && r.target < high]),
    ];
    if (set !== 'broad')
      groups.push(
        ['account', (r) => r.game.account[r.color]],
        ['others', (r) => !r.game.account[r.color]],
      );
    const everyone = toRows(test, { features: () => [] });
    console.log(
      `\n${TITLES[set]}: ${test.length} test games. ` +
        'Average error in rating points, rounded to the nearest 50:\n',
    );
    const head = groups.map(([n]) => n.padStart(10)).join('');
    console.log(`${''.padEnd(32)}${head}${'bias'.padStart(7)}  against the app before [95%]`);
    const counts = groups.map(([, has]) => String(everyone.filter(has).length).padStart(10));
    console.log(`${'players'.padEnd(32)}${counts.join('')}`);
    const errorsOf = (name: string) => {
      const candidate = all[name]!;
      const round = candidate.fixed ? up : nearest;
      return new Map(
        toRows(test, candidate).map((r) => [
          r.key,
          { r, error: round(predictBlended(models[name]!, r.features, r.timeClass)) - r.target },
        ]),
      );
    };
    const baseline = new Map(
      baselineName ? [...errorsOf(baselineName)].map(([k, v]) => [k, Math.abs(v.error)]) : [],
    );
    for (const name of Object.keys(all)) {
      const result = errorsOf(name);
      const list = [...result.values()];
      if (list.length === 0) continue;
      const error = (has: (r: Row) => boolean) => {
        const chosen = list.filter(({ r }) => has(r));
        return chosen.length ? mean(chosen.map(({ error }) => Math.abs(error))).toFixed(0) : '-';
      };
      const abs = new Map([...result].map(([k, v]) => [k, Math.abs(v.error)]));
      const bias = mean(list.map(({ error }) => error)).toFixed(0);
      const versus = name === baselineName ? '' : against(abs, baseline);
      console.log(
        `${name.padEnd(32)}${groups.map(([, has]) => error(has).padStart(10)).join('')}` +
          `${bias.padStart(7)}  ${versus}`,
      );
    }
  }
  return models;
}

const TITLES = {
  first: 'First 600 games',
  broad: 'Broad set',
  own: '300 more games of the account (its rating was fitted on, these games were not)',
};

const tidy = ({ base, weights }: LinearModel): LinearModel => ({
  base: {
    bullet: Number(base.bullet.toFixed(1)),
    blitz: Number(base.blitz.toFixed(1)),
    rapid: Number(base.rapid.toFixed(1)),
  },
  weights: weights.map((w) => Number(w.toFixed(4))),
});

const games = [
  ...toGames(await sampleGames(), 'first'),
  ...toGames(broadGames(), 'broad'),
  ...toGames(await ownGames(), 'own'),
];
const models = report(games);

// The clock values used for a player whose clock is unknown: ELO_FEATURES.typicalClock.
const clocks = games.flatMap((g) =>
  g.test
    ? []
    : COLORS.flatMap((c) => (g.parsed.moves.some((m) => m.clock !== null) ? [alone(g, c)] : [])),
);
const median = (values: number[]) => [...values].sort((x, y) => x - y)[values.length >> 1]!;
const typical = [0, 1, 2, 3].map((i) =>
  median(clocks.flatMap((v) => (v ? [v[v.length - 6 + i]!] : []))),
);
console.log(`\nTypical clock values: [${typical.map((v) => v.toFixed(3)).join(', ')}]`);
const both = ({ main, strong }: BlendedModel) => ({ main: tidy(main), strong: tidy(strong) });
const shipped = {
  paired: both(models['both players']!),
  alone: tidy(models['own moves only']!.main),
  stats: tidy(models['engine numbers (fallback)']!.main),
};
writeFileSync('packages/core/src/elo/model.json', `${JSON.stringify(shipped, null, 2)}\n`);
