/**
 * Compares labels with the ones the deep reference gives, for the old code and for many ways of
 * searching. Reads scripts/.cache only. Usage: npx tsx scripts/labels.ts [variant for the table]
 *
 * What counts as Best in the reference is fixed here, so that changing the app's own margin cannot
 * make the app look better: the top move, or a move that gives up at most 0.5% win chance.
 */
import {
  CLASSIFICATIONS,
  classifyMove,
  CONFIG,
  winPercent,
  type Classification,
  type Color,
  type EngineLine,
  type Lines,
  type ParsedMove,
  type PositionEval,
  type Score,
} from '../packages/core/src';
import { mean, readLines, referenceGames, type LoadedGame } from './calibration';
import { BEFORE_FILE, type BeforeRun } from './before';
import { REFERENCE_FILE, type ReferencePosition } from './reference';
import { TESTS_FILE, type SearchTest } from './search-tests';

const REFERENCE_MARGIN = 0.005;
const BAD = new Set<string>(['inaccuracy', 'mistake', 'miss', 'blunder']);

export interface Verdict {
  label: Classification;
  loss: number;
}
const key = (uuid: string, index: number) => `${uuid}-${index}`;

/** What is known about one position. */
type Known = PositionEval & {
  /** Score after the played move, if it does not come from the next position. */
  played?: Score;
};

/** Labels for one game after theory, from whatever evaluation `at` returns for each position. */
export function labelGame(
  game: LoadedGame,
  at: (index: number, move: ParsedMove) => Known | null,
  bestMargin?: number,
): (Verdict | null)[] {
  let previousLoss = 0;
  return game.parsed.moves.map((move, index) => {
    const before = index < game.bookPlies ? null : at(index, move);
    if (!before) return null;
    const after: PositionEval | null = before.played
      ? { fen: move.fenAfter, lines: [{ score: before.played, pv: [], depth: 0 }] }
      : at(index + 1, move);
    const { classification, loss } = classifyMove({
      move,
      previous: game.parsed.moves[index - 1] ?? null,
      previousLoss,
      before,
      // Missing only when the game ended there.
      after: after ?? before,
      isBook: false,
      ...(bestMargin !== undefined && { bestMargin }),
    });
    previousLoss = loss;
    return { label: classification, loss };
  });
}

export function referenceLabels(
  game: LoadedGame,
  reference: Map<string, ReferencePosition>,
  margin = REFERENCE_MARGIN,
) {
  return labelGame(
    game,
    (index, move) => {
      const position = reference.get(key(game.uuid, index));
      if (!position) return null;
      const [best, second] = position.lines as [EngineLine, EngineLine?];
      return {
        fen: move.fenBefore,
        lines: second ? [best, second] : [best],
        played: position.played.score,
      };
    },
    margin,
  );
}

export interface Agreement {
  moves: number;
  same: number;
  sameBad: number;
  lossError: number;
}
export function compare(pairs: [Verdict, Verdict][]): Agreement {
  return {
    moves: pairs.length,
    same: mean(pairs.map(([a, b]) => Number(a.label === b.label))),
    sameBad: mean(pairs.map(([a, b]) => Number(BAD.has(a.label) === BAD.has(b.label)))),
    lossError: mean(pairs.map(([a, b]) => Math.abs(a.loss - b.loss))),
  };
}
export const pairUp = (a: (Verdict | null)[][], b: (Verdict | null)[][]) =>
  a.flatMap((moves, g) =>
    moves.flatMap((x, i): [Verdict, Verdict][] => (x && b[g]![i] ? [[x, b[g]![i]!]] : [])),
  );
const percent = (x: number) => `${(x * 100).toFixed(1)}%`;

export function showMatrix(title: string, pairs: [Verdict, Verdict][]) {
  const labels = CLASSIFICATIONS.filter((c) => c !== 'book');
  console.log(`\n${title}: rows are the deep reference, columns our label`);
  console.log(`${''.padEnd(11)}${labels.map((c) => c.slice(0, 6).padStart(7)).join('')}   found`);
  for (const row of labels) {
    const of = pairs.filter(([, truth]) => truth.label === row);
    const cells = labels.map((c) => of.filter(([ours]) => ours.label === c).length);
    const found = of.length ? percent(cells[labels.indexOf(row)]! / of.length) : '-';
    console.log(
      `${row.padEnd(11)}${cells.map((n) => String(n).padStart(7)).join('')}${found.padStart(8)}`,
    );
  }
}

if (process.argv[1]?.endsWith('labels.ts')) {
  const reference = new Map(
    readLines<ReferencePosition>(REFERENCE_FILE).map((p) => [key(p.uuid, p.index), p]),
  );
  const all = readLines<SearchTest>(TESTS_FILE);
  const before = readLines<BeforeRun>(BEFORE_FILE);
  const games = await referenceGames();
  const table = (title: string, positions: SearchTest[], quick: boolean) => {
    const tests = new Map(positions.map((t) => [key(t.uuid, t.index), t]));
    // Every row is about the same moves: the ones that all ways of searching have an answer for.
    const shared = (g: LoadedGame, labels: (Verdict | null)[]) =>
      labels.map((x, i) =>
        tests.has(key(g.uuid, i)) && (tests.has(key(g.uuid, i + 1)) || !g.parsed.moves[i + 1])
          ? x
          : null,
      );
    const truth = games.map((g) => shared(g, referenceLabels(g, reference)));
    const strict = games.map((g) => shared(g, referenceLabels(g, reference, 0)));

    const moves = truth.flat().filter(Boolean).length;
    console.log(`\n${title}: ${moves} moves`);

    /** Every second game is kept apart: choices are made on the first half, checked on the other. */
    const report = (name: string, ours: (Verdict | null)[][], cost = '') => {
      const half = (odd: number) =>
        compare(
          pairUp(
            ours.filter((_, i) => i % 2 === odd),
            truth.filter((_, i) => i % 2 === odd),
          ),
        );
      const all = compare(pairUp(ours, truth));
      console.log(
        `${name.padEnd(34)}${percent(all.same).padStart(7)}${percent(half(0).same).padStart(8)}${percent(half(1).same).padStart(8)}` +
          `${percent(compare(pairUp(ours, strict)).same).padStart(9)}${percent(all.sameBad).padStart(10)}${(all.lossError * 100).toFixed(2).padStart(8)}  ${cost}`,
      );
    };
    console.log(
      `${'way of searching'.padEnd(34)}${'same'.padStart(7)}${'half 1'.padStart(8)}${'half 2'.padStart(8)}${'strict'.padStart(9)}${'good/bad'.padStart(10)}${'loss +-'.padStart(8)}  nodes per position`,
    );

    const fromBefore = (run: BeforeRun['run']) =>
      games.map((g) => {
        const result = before.find((r) => r.run === run && r.uuid === g.uuid);
        return g.parsed.moves.map((_, i): Verdict | null =>
          result && i >= g.bookPlies
            ? { label: result.classes[i] as Classification, loss: result.losses[i]! }
            : null,
        );
      });
    const runs = (['phone', 'fast', 'fast again', 'deep'] as const).filter((run) =>
      before.some((r) => r.run === run),
    );
    for (const run of runs) report(`before: ${run}`, fromBefore(run));
    if (runs.includes('fast again')) {
      const twice = compare(pairUp(fromBefore('fast'), fromBefore('fast again')));
      console.log(
        `before: the same game analysed twice gives the same label for ${percent(twice.same)} of moves`,
      );
    }

    interface Plan {
      /** Thousands of nodes for the best move, the pair, a full look at other moves. */
      top: number;
      pair: number | null;
      full: number;
      margin: number;
      /** Average the loss from the pair with the one from the position before and after the move. */
      mix?: boolean;
      /** Search the pair again with 500k if the loss is this close to a limit between two labels. */
      recheck?: number;
    }
    const LIMITS = [0.005, ...Object.values(CONFIG.loss)];
    /** The score that gives this win chance, 0-100. */
    const scoreOf = (win: number, color: Color): Score => {
      const cp = -Math.log(100 / Math.min(99.9, Math.max(0.1, win)) - 1) / 0.00368208;
      return { kind: 'cp', cp: color === 'white' ? cp : -cp };
    };
    const search = (plan: Plan, cost?: { nodes: number; positions: number }) =>
      games.map((g) =>
        labelGame(
          g,
          (index, move) => {
            const test = tests.get(key(g.uuid, index));
            if (!test) return null;
            const top = test.top[plan.top]!;
            if (cost) {
              cost.positions++;
              cost.nodes += plan.top;
            }
            const result: Known = { fen: move.fenBefore, lines: [top] };
            const other = test.others[`${plan.top}/${plan.full}`] ?? test.others['150/150'];
            if (other) result.lines.push(other);
            const pair = plan.pair === null ? undefined : test.pair[`${plan.top}/${plan.pair}`];
            if (pair) {
              if (cost) cost.nodes += plan.pair!;
              const read = (lines: Lines) => {
                const score = (uci: string) => lines.find((line) => line.pv[0] === uci)?.score;
                const [best, played] = [score(top.pv[0]!), score(move.uci)];
                return best && played && { best, played };
              };
              const lossOf = ({ best, played }: { best: Score; played: Score }) =>
                Math.max(0, winPercent(best, move.color) - winPercent(played, move.color)) / 100;
              let compared = read(pair);
              const deeper = test.pair['500/500'];
              if (compared && plan.recheck !== undefined) {
                const loss = lossOf(compared);
                if (deeper && LIMITS.some((limit) => Math.abs(limit - loss) <= plan.recheck!)) {
                  if (cost) cost.nodes += 500;
                  compared = read(deeper);
                }
              }
              const next = tests.get(key(g.uuid, index + 1))?.top[plan.top];
              if (compared && plan.mix && next) {
                const before = winPercent(top.score, move.color);
                const raw = Math.max(0, before - winPercent(next.score, move.color)) / 100;
                const loss = (lossOf(compared) + raw) / 2;
                compared = { best: top.score, played: scoreOf(before - loss * 100, move.color) };
              }
              if (compared) {
                const win = winPercent(top.score, move.color) - lossOf(compared) * 100;
                result.played = scoreOf(win, move.color);
              }
            }
            return result;
          },
          plan.margin,
        ),
      );
    const others = (top: number) =>
      top === 500 ? { full: 500 } : top === 75 ? { full: 75 } : { full: 150 };
    // -1: only the engine's own choice is Best, as it was before. 0: a move that loses nothing is too.
    for (const margin of [-1, 0, 0.005, 0.01])
      for (const [top, pair] of (
        [
          [75, null],
          [75, 37.5],
          [75, 75],
          [100, 50],
          [100, 100],
          [150, null],
          [150, 75],
          [150, 150],
          [500, null],
          [500, 250],
          [500, 500],
        ] as const
      ).filter(([top, pair]) => !quick || pair === null || (top === 150 && pair >= 75))) {
        if (quick && top === 100) continue;
        const cost = { nodes: 0, positions: 0 };
        const labels = search({ top, pair, ...others(top), margin }, cost);
        report(
          `${top}k + ${pair ?? 'no '}k pair, margin ${margin}`,
          labels,
          `${(cost.nodes / cost.positions).toFixed(0)}k`,
        );
      }
    for (const [name, plan] of [
      ['150k + 75k pair, averaged', { top: 150, pair: 75, mix: true }],
      ['150k + 150k pair, averaged', { top: 150, pair: 150, mix: true }],
      ['100k + 50k, borderline again', { top: 100, pair: 50, recheck: 0.005 }],
      ['150k + 75k, borderline again', { top: 150, pair: 75, recheck: 0.005 }],
      ['150k + 75k, wider borderline', { top: 150, pair: 75, recheck: 0.01 }],
      ['500k + 250k pair, averaged', { top: 500, pair: 250, mix: true }],
    ] as const) {
      if (quick && plan.top !== 150) continue;
      if (quick && 'recheck' in plan) continue;
      const cost = { nodes: 0, positions: 0 };
      const labels = search({ ...plan, ...others(plan.top), margin: 0 }, cost);
      report(`${name}, margin 0`, labels, `${(cost.nodes / cost.positions).toFixed(0)}k`);
    }

    for (const run of ['fast', 'deep'] as const)
      if (quick && runs.includes(run)) {
        showMatrix(`before, ${run}`, pairUp(fromBefore(run), truth));
        const now = search({
          top: run === 'fast' ? 150 : 500,
          pair: null,
          ...others(150),
          margin: CONFIG.best.margin,
        });
        showMatrix(`now, ${run}`, pairUp(now, truth));
      }
  };
  table(
    'Positions where every way of searching was tried',
    all.filter((t) => t.top['100']),
    false,
  );
  table('All positions, best candidates only', all, true);
}
