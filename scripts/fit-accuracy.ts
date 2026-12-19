/**
 * Looks for a formula that gives accuracies like chess.com's. Formulas are chosen by
 * cross-validation on recent fit games: chess.com's accuracies from before 2026 follow another
 * formula. The test games are only used for the final numbers.
 *
 * Games: the first set's with chess.com accuracies, the broad set's (analyse.ts --accuracies), and
 * the fit games of the 63 whose Game Review was read from screenshots.
 *
 * Usage: npx tsx scripts/fit-accuracy.ts            cross-validation, the test games stay unseen
 *        npx tsx scripts/fit-accuracy.ts --test "<formula>"   that formula on the test games
 */
import {
  isForced,
  lichessAccuracy,
  moveLoss,
  reviewGame,
  toCappedCp,
  winPercentFromCp,
  type ByColor,
  type Color,
  type TimeClass,
} from '../packages/core/src';
import { savedEvals, type Budget } from './analyse';
import {
  ARGS,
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

/** What the loss of a move depends on, so that it can be measured on any win-chance curve fast. */
interface Move {
  /** Pawns/100 for the mover, capped, before and after the move. */
  before: number;
  after: number;
  /** The engine's own choice, or opening theory: loses nothing. */
  free: boolean;
  /** Walking into mate loses at least this. */
  floor: number;
  /** The only legal move. */
  forced: boolean;
}
export interface Player {
  uuid: string;
  set: 'first' | 'broad';
  test: boolean;
  /** Played in 2026. */
  recent: boolean;
  timeClass: TimeClass;
  rating: number;
  target: number;
  lichess: number;
  /** What the app shows, with the constants in config.ts. */
  app: number;
  moves: Move[];
}

const lossOf = ({ before, after, free, floor }: Move, slope: number): number =>
  free
    ? 0
    : Math.max(floor, (winPercentFromCp(before, slope) - winPercentFromCp(after, slope)) / 100);

function playersOf(
  games: LoadedGame[],
  set: Player['set'],
  targets: (game: LoadedGame) => Record<Color, number> | undefined,
  budget: Budget,
): Player[] {
  const saved = savedEvals(budget);
  return games.flatMap((loaded) => {
    const { uuid, set: side, game, parsed } = loaded;
    const evals = saved.get(uuid)?.evals;
    const target = targets(loaded);
    if (!evals || !target) return [];
    const { moves, stats } = reviewGame(parsed, evals, book);
    const lichess = lichessAccuracy(evals.map((e) => toCappedCp(e.lines[0].score)));
    return COLORS.map((color): Player => {
      const sign = color === 'white' ? 1 : -1;
      const own = parsed.moves.flatMap((move, i): Move[] => {
        if (move.color !== color) return [];
        const best = evals[i]!.lines[0];
        const before = sign * toCappedCp(best.score);
        const after = sign * toCappedCp(evals[i + 1]!.lines[0].score);
        const free = best.pv[0] === move.uci || moves[i]!.classification === 'book';
        const plain = { before, after, free, floor: 0, forced: false };
        const real = free ? 0 : moveLoss(move, evals[i]!, evals[i + 1]!);
        const floor = real > lossOf(plain, 1) + 1e-9 ? real : 0;
        return [{ ...plain, floor, forced: isForced(move, evals[i]!) }];
      });
      return {
        uuid,
        set,
        test: side === 'test',
        recent: new Date(game.end_time * 1000).getUTCFullYear() === 2026,
        timeClass: game.time_class as TimeClass,
        rating: game[color].rating,
        target: target[color],
        lichess: lichess[color]!,
        app: stats[color].accuracy,
        moves: own,
      };
    });
  });
}

export async function players(budget: Budget = 'fast'): Promise<Player[]> {
  const stored = ({ game }: LoadedGame) => game.accuracies as ByColor<number> | undefined;
  // For the games in both lists, the accuracy that chess.com shows counts, not the one it stored.
  const shown = new Map(chessComReviews().map((r) => [r.uuid, r.accuracy]));
  const withStored = broadWithAccuracies();
  const known = new Set(withStored.map((g) => g.uuid));
  const extra = reviewGames().filter((g) => g.set === 'fit' && !known.has(g.uuid));
  return [
    ...playersOf(await sampleGames(), 'first', stored, budget),
    ...playersOf([...withStored, ...extra], 'broad', (g) => shown.get(g.uuid) ?? stored(g), budget),
  ];
}

/** Settings of one formula: decay, power, shape, slope, and how the slope grows with the rating. */
interface Formula {
  start: number[];
  /** Moves with only one legal reply are left out. */
  skipForced: boolean;
}
const FORMULAS: Record<string, Formula> = {
  'with shape': { start: [25, 0.4, 1.3, 0.8], skipForced: false },
  'with shape, forced left out': { start: [25, 0.4, 1.3, 0.8], skipForced: true },
  'the same on the labels’ curve': { start: [25, 0.4, 1.3], skipForced: true },
  'with shape and rating': { start: [25, 0.4, 1.3, 0.8, 0.1], skipForced: true },
};
function accuracyOf(player: Player, values: number[], skipForced: boolean): number {
  const [decay = 0, power = 1, shape = 1, slope = 1, byRating = 0] = values;
  const steep = Math.abs(slope) * Math.exp((byRating * (player.rating - 1200)) / 1000);
  let sum = 0;
  let count = 0;
  for (const move of player.moves) {
    if (skipForced && move.forced) continue;
    const loss = lossOf(move, steep);
    const score = loss > 0 ? 100 * Math.exp(-Math.abs(decay) * loss ** shape) : 100;
    sum += Math.max(1, score) ** power;
    count++;
  }
  return count ? Math.min(100, (sum / count) ** (1 / power)) : 100;
}
const errorsOf = (list: Player[], { skipForced }: Formula, values: number[]) =>
  list.map((p) => accuracyOf(p, values, skipForced) - p.target);
const off = (errors: number[]) => mean(errors.map(Math.abs));
const fit = (list: Player[], formula: Formula) =>
  minimise((v) => off(errorsOf(list, formula, v)), formula.start, 150);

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
  const chosen = process.argv.includes('--test') ? ARGS[2] : undefined;
  console.log(
    `Fitted on ${train.length} players of recent games (${train.filter((p) => p.set === 'broad').length} broad)`,
  );
  if (!chosen) {
    const FOLDS = 5;
    const foldOf = (p: Player) => hash(`accuracy${p.uuid}`) % FOLDS;
    console.log('Average difference from chess.com, cross-validated on them:');
    console.log(
      `  ${'the app, as it is'.padEnd(34)}${off(train.map((p) => p.app - p.target)).toFixed(3)}`,
    );
    let simplest: number[] | null = null;
    for (const [name, formula] of Object.entries(FORMULAS)) {
      const errors: number[] = Array(train.length).fill(0);
      for (let fold = 0; fold < FOLDS; fold++) {
        const values = fit(
          train.filter((p) => foldOf(p) !== fold),
          formula,
        );
        train.forEach((p, i) => {
          if (foldOf(p) === fold) errors[i] = errorsOf([p], formula, values)[0]!;
        });
      }
      const values = fit(train, formula);
      const versus = simplest ? difference(train, errors, simplest) : '';
      simplest ??= errors;
      console.log(
        `  ${name.padEnd(34)}${off(errors).toFixed(3)}  ${versus.padEnd(24)}${values.map((v) => v.toFixed(4)).join(' ')}`,
      );
    }
  } else {
    const formula = FORMULAS[chosen];
    if (!formula) throw new Error(`Say one of: ${Object.keys(FORMULAS).join(' | ')}`);
    const values = fit(train, formula);
    console.log(`${chosen}: ${values.map((v) => v.toFixed(4)).join(' ')}`);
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
      const now = errorsOf(list, formula, values);
      const show = (e: number[]) =>
        `${off(e).toFixed(2)} (${mean(e) > 0 ? '+' : ''}${mean(e).toFixed(1)})`.padEnd(14);
      console.log(
        `${name.padEnd(28)}${String(list.length).padStart(7)}  ${show(before)}${show(now)}${difference(list, now, before)}`,
      );
    }
  }
  process.exit(0);
}
