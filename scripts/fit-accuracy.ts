/**
 * Fits the constants of the accuracy formula (accuracy.ts) to chess.com's accuracies, on recent fit
 * games: chess.com's accuracies from before 2026 follow another formula. CALIBRATION.md has the other
 * formulas that were tried.
 *
 * Games: the first set's with chess.com accuracies, the broad set's (analyse.ts --accuracies), and
 * the fit games of the 63 whose Game Review was read from screenshots.
 *
 * Usage: npx tsx scripts/fit-accuracy.ts          cross-validation, the test games stay unseen
 *        npx tsx scripts/fit-accuracy.ts --test   the fitted constants on the test games
 */
import {
  isForced,
  moveLoss,
  reviewGame,
  type ByColor,
  type Color,
  type TimeClass,
} from '../packages/core/src';
import { savedEvals } from './analyse';
import {
  book,
  broadWithAccuracies,
  COLORS,
  hash,
  mean,
  reviewGames,
  sampleGames,
  type LoadedGame,
} from './calibration';
import { chessComReviews } from './chesscom-labels';
import { minimise } from './regression';

interface Move {
  /** Share of winning chances given up, as for the label. */
  loss: number;
  /** The only legal move; left out, as chess.com does. */
  forced: boolean;
}
interface Player {
  uuid: string;
  set: 'first' | 'broad';
  test: boolean;
  /** Played in 2026 or later. */
  recent: boolean;
  timeClass: TimeClass;
  rating: number;
  target: number;
  /** What the app shows, with the constants in config.ts. */
  app: number;
  moves: Move[];
}

function playersOf(
  games: LoadedGame[],
  set: Player['set'],
  targets: (game: LoadedGame) => Record<Color, number> | undefined,
): Player[] {
  const saved = savedEvals('fast');
  return games.flatMap((loaded) => {
    const { uuid, set: side, game, parsed } = loaded;
    const evals = saved.get(uuid)?.evals;
    const target = targets(loaded);
    if (!evals || !target) return [];
    const { moves, stats } = reviewGame(parsed, evals, book);
    return COLORS.map((color): Player => {
      const own = parsed.moves.flatMap((move, i): Move[] => {
        if (move.color !== color) return [];
        const isBook = moves[i]!.classification === 'book';
        const loss = isBook ? 0 : moveLoss(move, evals[i]!, evals[i + 1]!);
        return [{ loss, forced: isForced(move, evals[i]!) }];
      });
      return {
        uuid,
        set,
        test: side === 'test',
        recent: new Date(game.end_time * 1000).getUTCFullYear() >= 2026,
        timeClass: game.time_class as TimeClass,
        rating: game[color].rating,
        target: target[color],
        app: stats[color].accuracy,
        moves: own,
      };
    });
  });
}

async function players(): Promise<Player[]> {
  const stored = ({ game }: LoadedGame) => game.accuracies as ByColor<number> | undefined;
  // For the games in both lists, the accuracy that chess.com shows counts, not the one it stored.
  const shown = new Map(chessComReviews().map((r) => [r.uuid, r.accuracy]));
  const withStored = broadWithAccuracies();
  const known = new Set(withStored.map((g) => g.uuid));
  const extra = reviewGames().filter((g) => g.set === 'fit' && !known.has(g.uuid));
  return [
    ...playersOf(await sampleGames(), 'first', stored),
    ...playersOf([...withStored, ...extra], 'broad', (g) => shown.get(g.uuid) ?? stored(g)),
  ];
}

/** The formula of accuracy.ts, with these constants: decay, power and shape. */
function accuracyOf(player: Player, [decay = 0, power = 1, shape = 1]: number[]): number {
  let sum = 0;
  let count = 0;
  for (const { loss, forced } of player.moves) {
    if (forced) continue;
    const score = loss > 0 ? 100 * Math.exp(-Math.abs(decay) * loss ** shape) : 100;
    sum += Math.max(1, score) ** power;
    count++;
  }
  return count ? Math.min(100, (sum / count) ** (1 / power)) : 100;
}
const errorsOf = (list: Player[], constants: number[]) =>
  list.map((p) => accuracyOf(p, constants) - p.target);
const off = (errors: number[]) => mean(errors.map(Math.abs));
const fit = (list: Player[]) => minimise((v) => off(errorsOf(list, v)), [25, 0.4, 1.3], 150);

/** Average of the paired differences, with a 95% range from resampling whole games. */
function difference(list: Player[], now: number[], before: number[]): string {
  const games = [
    ...Map.groupBy(
      list.map((p, i) => ({ uuid: p.uuid, d: Math.abs(now[i]!) - Math.abs(before[i]!) })),
      (x) => x.uuid,
    ).values(),
  ].map((two) => two.map((x) => x.d));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const draws = Array.from({ length: 2000 }, () =>
    mean(games.flatMap(() => games[Math.floor(random() * games.length)]!)),
  ).sort((a, b) => a - b);
  const sign = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(2)}`;
  return `${sign(mean(games.flat()))} [${sign(draws[50]!)}, ${sign(draws[1949]!)}]`;
}

if (process.argv[1]?.endsWith('fit-accuracy.ts')) {
  const all = await players();
  const train = all.filter((p) => !p.test && p.recent);
  console.log(
    `Fitted on ${train.length} players of recent games (${train.filter((p) => p.set === 'broad').length} broad)`,
  );
  const constants = fit(train);
  console.log(`Decay, power and shape: ${constants.map((v) => v.toFixed(4)).join(' ')}`);
  if (!process.argv.includes('--test')) {
    const FOLDS = 5;
    const foldOf = (p: Player) => hash(`accuracy${p.uuid}`) % FOLDS;
    const errors: number[] = Array(train.length).fill(0);
    for (let fold = 0; fold < FOLDS; fold++) {
      const values = fit(train.filter((p) => foldOf(p) !== fold));
      train.forEach((p, i) => {
        if (foldOf(p) === fold) errors[i] = errorsOf([p], values)[0]!;
      });
    }
    console.log('Average difference from chess.com:');
    console.log(`  the app, as it is       ${off(train.map((p) => p.app - p.target)).toFixed(3)}`);
    console.log(`  fitted, cross-validated ${off(errors).toFixed(3)}`);
  } else {
    const groups: [string, (p: Player) => boolean][] = [
      ['broad', (p) => p.set === 'broad'],
      ...(['bullet', 'blitz', 'rapid'] as const).map((t): [string, (p: Player) => boolean] => [
        `broad ${t}`,
        (p) => p.set === 'broad' && p.timeClass === t,
      ]),
      ...(
        [
          [0, 700],
          [700, 1300],
          [1300, 2100],
          [2100, 4000],
        ] as const
      ).map(([low, high]): [string, (p: Player) => boolean] => [
        `broad rated ${low}-${high}`,
        (p) => p.set === 'broad' && p.rating >= low && p.rating < high,
      ]),
      ['broad, accuracy under 60', (p) => p.set === 'broad' && p.target < 60],
      ['broad, accuracy 90 and up', (p) => p.set === 'broad' && p.target >= 90],
      ['first set, 2026', (p) => p.set === 'first' && p.recent],
      ['first set, before 2026', (p) => p.set === 'first' && !p.recent],
    ];
    console.log(`\nTest games: average difference from chess.com (bias)`);
    console.log(`${''.padEnd(28)}players  the app       ${'fitted'.padEnd(14)}change [95%]`);
    const test = all.filter((p) => p.test);
    for (const [name, has] of groups) {
      const list = test.filter(has);
      if (!list.length) continue;
      const before = list.map((p) => p.app - p.target);
      const now = errorsOf(list, constants);
      const show = (e: number[]) =>
        `${off(e).toFixed(2)} (${mean(e) > 0 ? '+' : ''}${mean(e).toFixed(1)})`.padEnd(14);
      console.log(
        `${name.padEnd(28)}${String(list.length).padStart(7)}  ${show(before)}${show(now)}${difference(list, now, before)}`,
      );
    }
  }
  process.exit(0);
}
