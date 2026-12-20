/**
 * Our labels against chess.com's own, on the 84 games of scripts/review-sample.ts whose Game Review
 * was read from screenshots into scripts/.cache/chesscom-labels.json. Games 1-63 are split into fit
 * and test; games 64-84 are "new": they came after the label rules were chosen.
 *
 * In the move lists, every Brilliant, Great, Mistake and Blunder has an icon (they add up to the
 * totals for all 168 players), so each move is one of those four or "other": the strict metric.
 * A wrong Mistake costs as much as a missed one. Misses are only partly shown and the other labels
 * hardly at all; for those there are the totals per player.
 *
 * Usage: npx tsx scripts/chesscom-labels.ts [--save=<name>] [--against=<name>]
 * `--save` keeps today's labels in the cache; `--against` gives the gain since then, with its range.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { reviewGame, type Classification, type Color } from '../packages/core/src';
import { savedEvals } from './analyse';
import { book, CACHE, COLORS, mean, reviewGames, type LoadedGame } from './calibration';

/** One game's Game Review. `icons`: labels of the moves that had one, by half-move from 0. */
export interface ChessComReview {
  no: number;
  uuid: string;
  accuracy: Record<Color, number>;
  gameRating: Record<Color, number>;
  counts: Record<Color, Record<Classification, number>>;
  icons: Record<number, Classification>;
}
export const chessComReviews = (): ChessComReview[] =>
  JSON.parse(readFileSync(`${CACHE}/chesscom-labels.json`, 'utf8')) as ChessComReview[];

export interface Compared {
  game: LoadedGame;
  theirs: ChessComReview;
  ours: Classification[];
}
export type Labeller = (game: LoadedGame) => Classification[];

/** The app's own labels. */
export function appLabels(): Labeller {
  const saved = savedEvals('fast');
  return (g) =>
    reviewGame(g.parsed, saved.get(g.uuid)!.evals, book).moves.map((m) => m.classification);
}

export function compareAll(label: Labeller): Compared[] {
  const theirs = new Map(chessComReviews().map((r) => [r.uuid, r]));
  return [...reviewGames(), ...reviewGames(2)].map((game) => ({
    game,
    theirs: theirs.get(game.uuid)!,
    ours: label(game),
  }));
}

export const LOCATED = ['brilliant', 'great', 'mistake', 'blunder'] as const;
const strict = (label: Classification | undefined) =>
  LOCATED.find((located) => located === label) ?? 'other';

/** Moves where the strict labels agree, and all moves. */
const agreeing = ({ ours, theirs }: Compared): [number, number] => [
  ours.filter((label, i) => strict(label) === strict(theirs.icons[i])).length,
  ours.length,
];
const share = (pairs: [number, number][]) =>
  (100 * pairs.reduce((sum, [n]) => sum + n, 0)) / pairs.reduce((sum, [, n]) => sum + n, 0);
export const strictAgreement = (games: Compared[]) => share(games.map(agreeing));

/** Gain in strict agreement from `before` to `after` in points, with its 95% range by game. */
export function strictGain(before: Compared[], after: Compared[]) {
  const a = before.map(agreeing);
  const b = after.map(agreeing);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gains = Array.from({ length: 4000 }, () => {
    const picks = a.map(() => Math.floor(random() * a.length));
    return share(picks.map((i) => b[i]!)) - share(picks.map((i) => a[i]!));
  }).sort((x, y) => x - y);
  return { gain: share(b) - share(a), low: gains[100]!, high: gains[3899]! };
}

/** Precision, recall and F1 of one label on the moves with icons. Misses: a lower bound. */
export function scoreOf(label: Classification, games: Compared[]) {
  let right = 0;
  let ours = 0;
  let theirs = 0;
  for (const game of games)
    game.ours.forEach((own, i) => {
      const other = game.theirs.icons[i];
      if (own === label) ours++;
      if (other === label) theirs++;
      if (own === label && other === label) right++;
    });
  return { right, ours, theirs, f1: (2 * right) / (ours + theirs) };
}

if (process.argv[1]?.endsWith('chesscom-labels.ts')) {
  const all = compareAll(appLabels());
  const setOf = ({ game, theirs }: Compared) => (theirs.no > 63 ? 'new' : game.set);
  const SETS = ['fit', 'test', 'new', 'all'] as const;
  const inSet = (list: Compared[], set: (typeof SETS)[number]) =>
    list.filter((c) => set === 'all' || setOf(c) === set);
  for (const name of SETS) {
    const games = inSet(all, name);
    console.log(
      `${name}: ${games.length} games, strict agreement ${strictAgreement(games).toFixed(1)}%`,
    );
    for (const label of [...LOCATED, 'miss'] as const) {
      const { right, ours, theirs, f1 } = scoreOf(label, games);
      console.log(
        `  ${label.padEnd(10)} ours ${String(ours).padStart(3)}, chess.com ${String(theirs).padStart(3)}, same ${String(right).padStart(3)}, F1 ${f1.toFixed(2)}`,
      );
    }
  }
  const option = (name: string) =>
    process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
  const file = (name: string) => `${CACHE}/labels-${name}.json`;
  const [save, against] = [option('save'), option('against')];
  if (save) writeFileSync(file(save), JSON.stringify(all.map((c) => c.ours)));
  if (against) {
    const saved = JSON.parse(readFileSync(file(against), 'utf8')) as Classification[][];
    if (saved.length !== all.length)
      throw new Error(`${against} has ${saved.length} games, not ${all.length}: save it again.`);
    const before = all.map((c, i): Compared => ({ ...c, ours: saved[i]! }));
    for (const set of SETS) {
      const { gain, low, high } = strictGain(inSet(before, set), inSet(all, set));
      const [g, l, h] = [gain, low, high].map((x) => x.toFixed(2));
      console.log(`Gain against ${against}, ${set}: ${g} points [${l}, ${h}]`);
    }
  }
  console.log('\nTotals per player: ours against chess.com (average difference)');
  // As the app shows them: without forced moves, which chess.com leaves out too.
  const saved = savedEvals('fast');
  const counts = new Map(
    all.map(({ game: { uuid, parsed } }) => [
      uuid,
      reviewGame(parsed, saved.get(uuid)!.evals, book).stats,
    ]),
  );
  const labels = Object.keys(all[0]!.theirs.counts.white) as Classification[];
  for (const label of labels) {
    const pairs = all.flatMap(({ game, theirs }) =>
      COLORS.map((color) => [
        counts.get(game.uuid)![color].counts[label],
        theirs.counts[color][label],
      ]),
    );
    const total = (k: 0 | 1) => pairs.reduce((sum, p) => sum + p[k]!, 0);
    const off = mean(pairs.map(([a, b]) => Math.abs(a! - b!)));
    console.log(
      `  ${label.padEnd(10)} ${String(total(0)).padStart(5)} ${String(total(1)).padStart(5)}   ${off.toFixed(2)}`,
    );
  }
}
