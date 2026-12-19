/**
 * Picks the games and moves to look up in chess.com's Game Review, so that our labels can be
 * compared with chess.com's. Reads scripts/.cache, writes two spreadsheets there:
 *
 *   review-games.csv  one row per game: chess.com's label counts, accuracy and Game Rating per player
 *   review-moves.csv  one row per doubtful move: the label chess.com gives it
 *
 * Our labels, and why a move was picked (review-moves-why.json), are left out on purpose, so they cannot sway whoever fills the sheets in. Games keep
 * their fit/test side from split.json: tune on "fit", check on "test".
 * Usage: npx tsx scripts/review-sample.ts
 */
import { writeFileSync } from 'node:fs';
import {
  CONFIG,
  nodesFor,
  reviewGame,
  searchKey,
  STOCKFISH_BUILD,
  type MoveReview,
  type ParsedMove,
} from '../packages/core/src';
import { savedEvals } from './analyse';
import { book, CACHE, COLORS, hash, sampleGames, type LoadedGame } from './calibration';

const GAMES_PER_SET = 30;
const MOVES_PER_GAME = 3;

/** Why a move is worth checking. */
const KINDS = {
  mateLost: 'allows mate from a lost position (our mate rule)',
  border: 'just past the Blunder border (loss 0.20-0.25)',
  stillWinning: 'Blunder, but the mover is still winning or close',
  lichessBlunder: 'Mistake that Lichess would call a Blunder (loss 0.15-0.20)',
  miss: 'Miss',
  control: 'clear Blunder (loss over 0.30), to check that we agree',
} as const;
type Kind = keyof typeof KINDS;
const QUOTA: Record<Kind, number> = {
  mateLost: 25,
  border: 25,
  stillWinning: 15,
  lichessBlunder: 20,
  miss: 10,
  control: 10,
};

const config = CONFIG as unknown as { allowsMate: { within: number } };
function withoutMateRule<T>(run: () => T): T {
  const within = config.allowsMate.within;
  config.allowsMate.within = 0;
  try {
    return run();
  } finally {
    config.allowsMate.within = within;
  }
}

function kindOf(now: MoveReview, noRule: MoveReview): Kind | null {
  if (now.classification === 'blunder' && noRule.classification !== 'blunder')
    return now.winBefore < 35 ? 'mateLost' : null;
  if (now.classification === 'miss') return 'miss';
  if (now.classification === 'mistake' && now.loss >= 0.15) return 'lichessBlunder';
  if (now.classification !== 'blunder') return null;
  if (now.winAfter >= 55) return 'stillWinning';
  if (now.loss <= 0.25) return 'border';
  if (now.loss > 0.3) return 'control';
  return null;
}

interface Candidate {
  g: LoadedGame;
  move: ParsedMove;
  kind: Kind;
}

const search = searchKey(STOCKFISH_BUILD, nodesFor('fast'));
const saved = savedEvals('fast');
const candidates = new Map<string, Candidate[]>();
const games: LoadedGame[] = [];
for (const g of await sampleGames()) {
  const entry = saved.get(g.uuid);
  if (!entry || entry.search !== search) continue;
  const review = () => reviewGame(g.parsed, entry.evals, book).moves;
  const now = review();
  const noRule = withoutMateRule(review);
  const found: Candidate[] = [];
  g.parsed.moves.forEach((move, i) => {
    const kind = kindOf(now[i]!, noRule[i]!);
    if (kind) found.push({ g, move, kind });
  });
  candidates.set(g.uuid, found);
  games.push(g);
}

// Games: an even spread over time class and rating, preferring games with doubtful moves.
const band = (g: LoadedGame) => {
  const r = (g.game.white.rating + g.game.black.rating) / 2;
  return r < 600 ? '<600' : r < 1000 ? '600-999' : r < 1300 ? '1000-1299' : '1300+';
};
const doubtful = (g: LoadedGame) =>
  new Set(
    candidates
      .get(g.uuid)!
      .filter((c) => c.kind !== 'control')
      .map((c) => c.kind),
  ).size;
const chosen: LoadedGame[] = [];
for (const set of ['fit', 'test'] as const) {
  const strata = [
    ...Map.groupBy(
      games.filter((g) => g.set === set),
      (g) => `${g.game.time_class} ${band(g)}`,
    ).values(),
  ].map((list) => list.sort((a, b) => doubtful(b) - doubtful(a) || hash(a.uuid) - hash(b.uuid)));
  let taken = 0;
  for (let round = 0; taken < GAMES_PER_SET; round++)
    for (const list of strata)
      if (list[round] && taken < GAMES_PER_SET) {
        chosen.push(list[round]!);
        taken++;
      }
}

// Moves: each kind up to its quota, spread over the chosen games.
const perGame = new Map<string, number>();
const moves: Candidate[] = [];
for (const kind of Object.keys(QUOTA) as Kind[]) {
  const pool = chosen
    .flatMap((g) => candidates.get(g.uuid)!.filter((c) => c.kind === kind))
    .sort((a, b) => hash(a.g.uuid + a.move.ply) - hash(b.g.uuid + b.move.ply));
  let taken = 0;
  for (const c of pool) {
    if (taken >= QUOTA[kind] || (perGame.get(c.g.uuid) ?? 0) >= MOVES_PER_GAME) continue;
    perGame.set(c.g.uuid, (perGame.get(c.g.uuid) ?? 0) + 1);
    moves.push(c);
    taken++;
  }
}
const order = new Map(chosen.map((g, i) => [g.uuid, i]));
moves.sort((a, b) => order.get(a.g.uuid)! - order.get(b.g.uuid)! || a.move.ply - b.move.ply);

const csv = (rows: (string | number)[][]) =>
  rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n') + '\r\n';
const LABELS = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];
const gameNo = new Map(chosen.map((g, i) => [g.uuid, i + 1]));
writeFileSync(
  `${CACHE}/review-games.csv`,
  csv([
    ['game', 'link', 'set', 'player', 'colour', 'accuracy', 'game rating', ...LABELS],
    ...chosen.flatMap((g) =>
      COLORS.map((color) => [
        gameNo.get(g.uuid)!,
        g.game.url,
        g.set,
        g.game[color].username,
        color,
        '',
        '',
        ...LABELS.map(() => ''),
      ]),
    ),
  ]),
);
writeFileSync(
  `${CACHE}/review-moves.csv`,
  csv([
    ['game', 'link', 'move', 'chess.com label', 'uuid', 'ply'],
    ...moves.map(({ g, move }) => [
      gameNo.get(g.uuid)!,
      g.game.url,
      `${move.moveNumber}${move.color === 'white' ? '.' : '...'} ${move.san}`,
      '',
      g.uuid,
      move.ply,
    ]),
  ]),
);
// Why each move was picked, kept apart so that it does not show in the sheet.
writeFileSync(
  `${CACHE}/review-moves-why.json`,
  JSON.stringify(
    moves.map(({ g, move, kind }) => ({ uuid: g.uuid, ply: move.ply, why: KINDS[kind] })),
  ),
);

const count = <T>(items: T[], key: (x: T) => string) =>
  Object.fromEntries([...Map.groupBy(items, key)].map(([k, v]) => [k, v.length]));
console.log(
  `${chosen.length} games`,
  count(chosen, (g) => `${g.set} ${g.game.time_class}`),
);
console.log('by rating', count(chosen, band));
console.log(
  `${moves.length} moves`,
  count(moves, (m) => m.kind),
);
console.log(`written to ${CACHE}/review-games.csv and ${CACHE}/review-moves.csv`);
