/**
 * Looks for a formula that gives accuracies like chess.com's. Formulas are chosen by
 * cross-validation on the fit games; the test games are only used for the final numbers.
 * Usage: npx tsx scripts/fit-accuracy.ts [formula to show on the test games]
 */
import {
  lichessAccuracy,
  moveLoss,
  reviewGame,
  toCappedCp,
  type ByColor,
  type TimeClass,
} from '../packages/core/src';
import { savedEvals, type Budget } from './analyse';
import { book, COLORS, mean, oldAnalyses, sampleGames, samples } from './calibration';
import { minimise } from './regression';

export interface Move {
  /** Win chance lost, 0-100. */
  loss: number;
  /** Win chance before the move, 0-100. */
  win: number;
  book: boolean;
  /** Win chance lost (0-100) on a curve `slope` times as steep. */
  lossAt: (slope: number) => number;
}
export interface Player {
  game: number;
  test: boolean;
  timeClass: TimeClass;
  target: number;
  lichess: number;
  /** What the app shows, with the constants in config.ts. */
  app: number;
  moves: Move[];
}

export async function players(budget: Budget = 'fast'): Promise<Player[]> {
  const saved = savedEvals(budget);
  return (await sampleGames()).flatMap(({ uuid, set, game, parsed }, index) => {
    const evals = saved.get(uuid)?.evals;
    if (!evals || !game.accuracies) return [];
    const { moves, stats } = reviewGame(parsed, evals, book);
    const lichess = lichessAccuracy(evals.map((e) => toCappedCp(e.lines[0].score)));
    return COLORS.map((color): Player => ({
      game: index,
      test: set === 'test',
      timeClass: game.time_class as TimeClass,
      target: (game.accuracies as ByColor<number>)[color],
      lichess: lichess[color]!,
      app: stats[color].accuracy,
      moves: moves.flatMap((m, i) => {
        const move = parsed.moves[i]!;
        if (move.color !== color) return [];
        const lossAt = (slope: number) => moveLoss(move, evals[i]!, evals[i + 1]!, slope) * 100;
        return [
          { loss: m.loss * 100, win: m.winBefore, book: m.classification === 'book', lossAt },
        ];
      }),
    }));
  });
}

/** The accuracies of the first 260 games, computed before any of the changes. */
const testGames = new Set((await samples()).filter((s) => s.set === 'test').map((s) => s.uuid));
const oldAccuracies = () =>
  oldAnalyses().flatMap((g) =>
    g.chesscom && testGames.has(g.uuid)
      ? COLORS.map((c) => ({ lichess: g.stats[c].accuracy, target: g.chesscom![c] }))
      : [],
  );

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
  'the app, as it is': { start: [], of: (p) => p.app },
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
  'power mean, theory perfect': {
    start: [0.04, 0.5],
    of: ({ moves }, [k, p]) =>
      powerMean(
        moves.map((m) => (m.book ? 100 : decay(m.loss, k!))),
        p!,
      ),
  },
  'flatter curve, power mean': {
    start: [0.04, 0.3, 0.5],
    of: ({ moves }, [k, p, slope]) =>
      powerMean(
        moves.map((m) => (m.book ? 100 : decay(m.lossAt(Math.abs(slope!)), k!))),
        p!,
      ),
  },
  'power mean, stretched': {
    start: [0.1, 0.3, 1],
    of: ({ moves }, [k, p, b]) =>
      100 -
      b! *
        (100 -
          powerMean(
            moves.map((m) => decay(m.loss, k!)),
            p!,
          )),
  },
  'average loss, curve': {
    start: [0.04, 1],
    of: ({ moves }, [k, s]) => decay(mean(moves.map((m) => m.loss)), k!, s),
  },
  'with shape, theory left out': {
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
  'with shape, less when decided': {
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
  let chosen = { name: '', error: Infinity };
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
    if (formula.start.length && mean(errors) < chosen.error) chosen = { name, error: mean(errors) };
    const values = fit(train, formula);
    console.log(
      `  ${name.padEnd(32)}${mean(errors).toFixed(2)}   ${values.map((v) => v.toFixed(4)).join(' ')}`,
    );
  }
  const before = oldAccuracies();
  console.log(
    `\nBefore, on the ${before.length} players of the old test games: ` +
      `${mean(before.map((p) => Math.abs(p.lichess - p.target))).toFixed(1)} off, ` +
      `bias ${mean(before.map((p) => p.lichess - p.target)).toFixed(1)}`,
  );
  console.log('\nAverage difference from chess.com on the test games, and bias:');
  /** Share of the player's moves made with the game already decided (win chance over 90 or under 10). */
  const decided = (p: Player) => mean(p.moves.map((m) => (m.win > 90 || m.win < 10 ? 1 : 0)));
  const groups: [string, (p: Player) => boolean][] = [
    ['all', () => true],
    ...(['bullet', 'blitz', 'rapid'] as const).map((t): [string, (p: Player) => boolean] => [
      t,
      (p) => p.timeClass === t,
    ]),
    ['decided<20%', (p) => decided(p) < 0.2],
    ['decided>60%', (p) => decided(p) > 0.6],
    ['under 60', (p) => p.target < 60],
    ['60-70', (p) => p.target >= 60 && p.target < 70],
    ['70-80', (p) => p.target >= 70 && p.target < 80],
    ['80-90', (p) => p.target >= 80 && p.target < 90],
    ['90 and up', (p) => p.target >= 90],
  ];
  const names = ['Lichess, as it is', 'the app, as it is', process.argv[2] ?? chosen.name];
  console.log(`${''.padEnd(32)}${groups.map(([g]) => g.padStart(13)).join('')}`);
  console.log(
    `${'players'.padEnd(32)}${groups.map(([, has]) => String(test.filter(has).length).padStart(13)).join('')}`,
  );
  for (const name of names) {
    const formula = FORMULAS[name]!;
    const values = fit(train, formula);
    const cells = groups.map(([, has]) => {
      const list = test.filter(has);
      if (list.length === 0) return '-';
      const bias = mean(list.map((p) => clamp(formula.of(p, values)) - p.target));
      return `${errorOf(list, formula, values).toFixed(1)} (${bias > 0 ? '+' : ''}${bias.toFixed(1)})`;
    });
    console.log(`${name.padEnd(32)}${cells.map((c) => c.padStart(13)).join('')}`);
  }

  console.log('\nThe accuracy shown for the same games with other search budgets:');
  for (const budget of ['phone', 'deep'] as const) {
    const changes = (await players(budget)).flatMap((p, i) => {
      // Two players per game, White first, in both lists.
      const other = all.filter((q) => q.game === p.game)[i % 2];
      return other ? [p.app - other.app] : [];
    });
    if (changes.length)
      console.log(
        `  ${budget} against fast, ${changes.length} players: ` +
          `${mean(changes.map(Math.abs)).toFixed(1)} apart, bias ${mean(changes).toFixed(1)}`,
      );
  }
}
