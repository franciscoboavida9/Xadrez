/**
 * Fits the constants of the Elo formula (CONFIG.elo.game) to chess.com's own Game Ratings, on the
 * games whose Game Review was read from screenshots, and prints how far off it is.
 *
 *   npx tsx scripts/fit-elo.ts
 *
 * Cross-validated by game: every player is judged by constants fitted without their game.
 * `model.json`, for games in which nobody has a rating, was fitted by an older version of this
 * script (git show fec7e2e:scripts/fit-elo.ts).
 */
import {
  CONFIG,
  estimateElo,
  MAIA_GRID,
  reviewGame,
  roundElo,
  type ByColor,
  type MaiaResult,
  type PlayerStats,
} from '../packages/core/src';
import { FINE_GRID, MAIA_FINE_FILE, savedEvals, type SavedMaia } from './analyse';
import { book, COLORS, mean, readLines, reviewGames } from './calibration';
import { chessComReviews } from './chesscom-labels';
import { minimise } from './regression';

const FOLDS = 7;

interface Player {
  no: number;
  rating: number;
  stats: PlayerStats;
  /** chess.com's Game Rating. */
  target: number;
  /** What the app shows, and what it would show if nobody had a rating. */
  app: number;
  unrated: number;
}

/** The saved curves (at FINE_GRID) at the ratings the app asks (MAIA_GRID). */
function atAppGrid({ moves, curves }: MaiaResult): MaiaResult {
  const pick = (curve: number[] | null) =>
    curve && MAIA_GRID.map((rating) => curve[FINE_GRID.indexOf(rating)]!);
  return { moves, curves: { white: pick(curves.white), black: pick(curves.black) } };
}

function load(): Player[] {
  const evals = savedEvals('fast');
  const curves = new Map(readLines<SavedMaia>(MAIA_FINE_FILE).map((m) => [m.uuid, m.maia]));
  const reviews = new Map(chessComReviews().map((r) => [r.uuid, r]));
  return [...reviewGames(), ...reviewGames(2)].flatMap(({ uuid, game, parsed }) => {
    const { no, gameRating } = reviews.get(uuid)!;
    const { stats } = reviewGame(parsed, evals.get(uuid)!.evals, book);
    const nobody = {
      ...parsed,
      white: { ...parsed.white, rating: null },
      black: { ...parsed.black, rating: null },
    };
    const app = estimateElo({ stats, maia: null, game: parsed });
    const maia = atAppGrid(curves.get(uuid)!);
    const unrated: ByColor<number | null> = estimateElo({ stats, maia, game: nobody });
    return COLORS.map((color) => ({
      no,
      rating: game[color].rating,
      stats: stats[color],
      target: gameRating[color],
      app: app[color]!,
      unrated: unrated[color]!,
    }));
  });
}

/** `gameElo` with other constants than the app's, in the order of CONFIG.elo.game. */
function withConstants(p: number[], { rating, stats }: Player): number {
  const [reach, reachPer, middle, middlePer, width, losing] = p as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const corrected = stats.accuracy + losing * Math.min(0, stats.winChance - 50);
  return (
    rating +
    (reach + reachPer * rating) * Math.tanh((corrected - middle - middlePer * rating) / width)
  );
}
const { reach, middle, width, losing } = CONFIG.elo.game;
const APP = [...reach, ...middle, width, losing];

/** Where the search starts: not from the app's constants, which have seen every game. */
const START = [800, -0.1, 65, 0.005, 16, 0.3];

/** Within the limits but not rounded, so that small steps change the error. */
const limited = (rating: number) => Math.max(CONFIG.elo.min, Math.min(CONFIG.elo.max, rating));
function fit(players: Player[]): number[] {
  const error = (p: number[]) =>
    mean(players.map((player) => Math.abs(limited(withConstants(p, player)) - player.target)));
  // A second start from where the first one ended gets out of a corner.
  return minimise(error, minimise(error, START, 900), 900);
}

const BANDS = [0, 700, 1300, 1700, 2100, Infinity];
function report(name: string, players: Player[], shown: (player: Player) => number): void {
  const errors = players.map((player) => ({ player, error: shown(player) - player.target }));
  const off = (list: typeof errors) =>
    (list.length ? mean(list.map(({ error }) => Math.abs(error))).toFixed(0) : '-').padStart(8);
  const sorted = errors.map(({ error }) => Math.abs(error)).sort((a, b) => a - b);
  const bands = BANDS.slice(0, -1).map((low, i) =>
    off(errors.filter(({ player: { rating } }) => rating >= low && rating < BANDS[i + 1]!)),
  );
  const median = String(sorted[sorted.length >> 1]).padStart(8);
  const bias = mean(errors.map(({ error }) => error)).toFixed(0);
  console.log(name.padEnd(34) + off(errors) + median + bias.padStart(8) + bands.join(''));
}

if (process.argv[1]?.endsWith('fit-elo.ts')) {
  const players = load();
  const folds = Array.from({ length: FOLDS }, (_, k) =>
    fit(players.filter(({ no }) => no % FOLDS !== k)),
  );
  console.log(`${players.length} players. Points from chess.com's Game Rating, by real rating:\n`);
  console.log(
    ''.padEnd(34) +
      ['mean', 'median', 'bias', '<700', '-1299', '-1699', '-2099', '2100+']
        .map((title) => title.padStart(8))
        .join(''),
  );
  report('real rating only', players, ({ rating }) => roundElo(rating));
  report('fitted, cross-validated', players, (p) =>
    roundElo(withConstants(folds[p.no % FOLDS]!, p)),
  );
  report('the app', players, ({ app }) => app);
  report('the app, nobody has a rating', players, ({ unrated }) => unrated);
  const early = fit(players.filter(({ no }) => no <= 63));
  const later = players.filter(({ no }) => no > 63);
  report('fitted on 1-63, tested on 64-84', later, (p) => roundElo(withConstants(early, p)));
  const digits = [0, 2, 1, 4, 1, 2];
  const show = (p: number[]) => p.map((value, i) => value.toFixed(digits[i])).join(', ');
  console.log(`\nFitted on all: ${show(fit(players))}\nIn the app:    ${show(APP)}`);
}
