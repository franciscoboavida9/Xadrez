/**
 * Looks for a formula that gives accuracies like chess.com's. Formulas are chosen by
 * cross-validation on the fit games; the test games are only used for the final numbers.
 * Usage: npx tsx scripts/fit-accuracy.ts
 */
import {
  lichessAccuracy,
  reviewGame,
  toCappedCp,
  type ByColor,
  type TimeClass,
} from '../packages/core/src';
import { EVALS_FILE, type SavedEvals } from './analyse';
import { book, COLORS, mean, oldAnalyses, readLines, sampleGames } from './calibration';
import { minimise } from './regression';

export interface Move {
  /** Win chance lost, 0-100. */
  loss: number;
  /** Win chance before the move, 0-100. */
  win: number;
  book: boolean;
}
export interface Player {
  game: number;
  test: boolean;
  timeClass: TimeClass;
  target: number;
  lichess: number;
  moves: Move[];
}

export async function players(): Promise<Player[]> {
  const saved = new Map(
    readLines<SavedEvals>(EVALS_FILE).flatMap((e) => (e.budget === 'fast' ? [[e.uuid, e]] : [])),
  );
  return (await sampleGames()).flatMap(({ uuid, set, game, parsed }, index) => {
    const evals = saved.get(uuid)?.evals;
    if (!evals || !game.accuracies) return [];
    const { moves } = reviewGame(parsed, evals, book);
    const lichess = lichessAccuracy(evals.map((e) => toCappedCp(e.lines[0].score)));
    return COLORS.map((color): Player => ({
      game: index,
      test: set === 'test',
      timeClass: game.time_class as TimeClass,
      target: (game.accuracies as ByColor<number>)[color],
      lichess: lichess[color]!,
      moves: moves.flatMap((m, i) =>
        parsed.moves[i]!.color === color
          ? [{ loss: m.loss * 100, win: m.winBefore, book: m.classification === 'book' }]
          : [],
      ),
    }));
  });
}

const clamp = (x: number) => Math.max(0, Math.min(100, x));
/** Power mean: 1 is the ordinary average, lower values punish bad moves more. */
const powerMean = (values: number[], p: number) =>
  Math.abs(p) < 0.01
    ? Math.exp(mean(values.map((v) => Math.log(Math.max(1, v)))))
    : mean(values.map((v) => Math.max(1, v) ** p)) ** (1 / p);
const decay = (loss: number, k: number, shape = 1) => 100 * Math.exp(-Math.abs(k) * loss ** shape);

interface Formula {
  start: number[];
  of: (player: Player, values: number[]) => number;
}
const FORMULAS: Record<string, Formula> = {
  'Lichess, as it is': { start: [], of: (p) => p.lichess },
  'Lichess, stretched': { start: [0, 1], of: (p, [a, b]) => a! + b! * p.lichess },
  'curve, average': {
    start: [0.04],
    of: ({ moves }, [k]) => mean(moves.map((m) => decay(m.loss, k!))),
  },
  'curve, power mean': {
    start: [0.04, 0.5],
    of: ({ moves }, [k, p]) =>
      powerMean(
        moves.map((m) => decay(m.loss, k!)),
        p!,
      ),
  },
  'curve with shape, average': {
    start: [0.04, 1],
    of: ({ moves }, [k, s]) => mean(moves.map((m) => decay(m.loss, k!, s))),
  },
  'curve with shape, power mean': {
    start: [0.04, 1, 0.5],
    of: ({ moves }, [k, s, p]) =>
      powerMean(
        moves.map((m) => decay(m.loss, k!, s)),
        p!,
      ),
  },
  'average loss, curve': {
    start: [0.04, 1],
    of: ({ moves }, [k, s]) => decay(mean(moves.map((m) => m.loss)), k!, s),
  },
  'same, theory left out': {
    start: [0.04, 1, 0.5],
    of: ({ moves }, [k, s, p]) => {
      const own = moves.filter((m) => !m.book);
      return own.length
        ? powerMean(
            own.map((m) => decay(m.loss, k!, s)),
            p!,
          )
        : 100;
    },
  },
  'same, less weight when decided': {
    start: [0.04, 1, 0.5],
    of: ({ moves }, [k, s, w]) => {
      const weights = moves.map((m) => Math.abs(w!) + (m.win * (100 - m.win)) / 2500);
      const total = weights.reduce((a, b) => a + b, 0);
      return moves.reduce((sum, m, i) => sum + decay(m.loss, k!, s) * weights[i]!, 0) / total;
    },
  },
};

const errorOf = (list: Player[], { of }: Formula, values: number[]) =>
  mean(list.map((p) => Math.abs(clamp(of(p, values)) - p.target)));
const fit = (list: Player[], formula: Formula) =>
  formula.start.length ? minimise((v) => errorOf(list, formula, v), formula.start) : [];

if (process.argv[1]?.endsWith('fit-accuracy.ts')) {
  const all = await players();
  const [train, test] = [all.filter((p) => !p.test), all.filter((p) => p.test)];
  console.log(`${train.length} players to fit on, ${test.length} to test on`);

  const FOLDS = 10;
  console.log('\nAverage difference from chess.com (cross-validated on the fit games):');
  for (const [name, formula] of Object.entries(FORMULAS)) {
    const errors: number[] = [];
    for (let fold = 0; fold < FOLDS; fold++) {
      const values = fit(
        train.filter((p) => p.game % FOLDS !== fold),
        formula,
      );
      const unseen = train.filter((p) => p.game % FOLDS === fold);
      if (unseen.length)
        errors.push(...unseen.map((p) => Math.abs(clamp(formula.of(p, values)) - p.target)));
    }
    const values = fit(train, formula);
    console.log(
      `  ${name.padEnd(32)}${mean(errors).toFixed(2)}   ${values.map((v) => v.toFixed(4)).join(' ')}`,
    );
  }
  void test;
  void oldAnalyses;
}
