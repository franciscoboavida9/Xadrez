/** What the calibration scripts share: which games, the fixed split, and the files in the cache. */
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  findOpening,
  parsePgn,
  type ByColor,
  type ChessComGame,
  type OpeningBook,
  type ParsedGame,
  type TimeClass,
} from '../packages/core/src';
import openings from '../packages/core/src/openings-data.json';
import { allGames } from './games';

export const CACHE = 'scripts/.cache';
export const COLORS = ['white', 'black'] as const;
export const book = openings as unknown as OpeningBook;
export const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** The first calibration: 260 games analysed before any of the changes. Never written to. */
export interface OldAnalysis {
  uuid: string;
  timeClass: TimeClass;
  ratings: ByColor<number>;
  chesscom: ByColor<number> | null;
  stats: ByColor<import('../packages/core/src').PlayerStats>;
  classes: string[];
  maia: { moves: ByColor<number>; curves: ByColor<number[] | null> };
}

export function readLines<T>(file: string): T[] {
  const path = `${CACHE}/${file}`;
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').split('\n');
  // A run that was stopped halfway can leave half a line at the end.
  return lines.flatMap((line) => {
    try {
      return [JSON.parse(line) as T];
    } catch {
      return [];
    }
  });
}
export const appendLine = (file: string, value: unknown) =>
  appendFileSync(`${CACHE}/${file}`, `${JSON.stringify(value)}\n`);

export function oldAnalyses(): OldAnalysis[] {
  const games = readLines<OldAnalysis>('analysed.jsonl');
  if (games.length === 0)
    throw new Error('scripts/.cache/analysed.jsonl is missing. It cannot be rebuilt; stop here.');
  return games;
}

/** A fixed pseudo-random order (FNV-1a), so every run picks the same games. */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  // Spreads similar ids apart.
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}
const SEED = 'chess-review-2026';
const shuffled = <T>(items: T[], id: (item: T) => string, salt: string): T[] =>
  [...items].sort((a, b) => hash(SEED + salt + id(a)) - hash(SEED + salt + id(b)));

/** Takes turns between groups, so rare ones are not drowned out. */
function takeTurns<T>(items: T[], group: (item: T) => string): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(group(item), [...(groups.get(group(item)) ?? []), item]);
  const order: T[] = [];
  for (let i = 0; order.length < items.length; i++)
    for (const list of groups.values()) if (i < list.length) order.push(list[i]!);
  return order;
}

/** The broad set, written by scripts/collect.ts. */
export const BROAD_FILE = 'broad.jsonl';

/** Whether a game can be used: standard chess, rated, a live time class, ten moves each at least. */
export const usable = (g: ChessComGame) =>
  g.rules === 'chess' &&
  g.rated &&
  ['bullet', 'blitz', 'rapid'].includes(g.time_class) &&
  /\b10\. .*\b10\.\.\. /s.test(g.pgn ?? '');

export interface Sample {
  uuid: string;
  set: 'fit' | 'test';
}
const TOTAL = 600;
const TEST_SHARE = 0.3;

/**
 * The games used for everything: the 260 old ones plus games with chess.com accuracies, 600 in all,
 * in a fixed order. Both players of a game are on the same side of the split. Saved in the cache.
 */
export async function samples(): Promise<Sample[]> {
  const file = `${CACHE}/split.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as Sample[];
  const games = (await allGames()).filter(usable);
  const byId = new Map(games.map((g) => [g.uuid, g]));
  const group = (g: ChessComGame) => `${g.time_class}-${Math.floor(g.white.rating / 200)}`;
  const old = oldAnalyses().map((g) => byId.get(g.uuid)!);
  const oldIds = new Set(old.map((g) => g.uuid));
  const extra = takeTurns(
    shuffled(
      games.filter((g) => g.accuracies && !oldIds.has(g.uuid)),
      (g) => g.uuid,
      'extra',
    ),
    group,
  ).slice(0, TOTAL - old.length);

  const all = [...old, ...extra];
  const test = new Set<string>();
  // 30% of every time class, with and without chess.com accuracies.
  const strata = Map.groupBy(all, (g) => `${g.time_class}-${Boolean(g.accuracies)}`);
  for (const games of strata.values())
    for (const g of shuffled(games, (g) => g.uuid, 'split').slice(0, games.length * TEST_SHARE))
      test.add(g.uuid);
  const result = takeTurns(
    shuffled(all, (g) => g.uuid, 'order'),
    group,
  ).map((g): Sample => ({ uuid: g.uuid, set: test.has(g.uuid) ? 'test' : 'fit' }));
  writeFileSync(file, JSON.stringify(result));
  return result;
}

/**
 * The games parsed. Parsing thousands of PGNs takes a minute, so the result is kept in the cache,
 * and made again when the games or the parser change.
 */
function parseAll(name: string, games: ChessComGame[]): ParsedGame[] {
  const file = `${CACHE}/parsed-${name}.json`;
  const parser = ['packages/core/src/pgn.ts', 'node_modules/chess.js/package.json'];
  const key = hash(
    [...parser.map((path) => readFileSync(path, 'utf8')), ...games.map((g) => g.pgn)].join('\n'),
  );
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { key: number; parsed: ParsedGame[] };
    if (saved.key === key) return saved.parsed;
  }
  const parsed = games.map((g) => parsePgn(g.pgn!));
  // Renamed into place, so that scripts running side by side never read half a file.
  const draft = `${file}.${process.pid}`;
  writeFileSync(draft, JSON.stringify({ key, parsed }));
  renameSync(draft, file);
  return parsed;
}

export interface LoadedGame extends Sample {
  game: ChessComGame;
  parsed: ParsedGame;
  bookPlies: number;
}
export async function sampleGames(): Promise<LoadedGame[]> {
  const byId = new Map((await allGames()).map((g) => [g.uuid, g]));
  const all = await samples();
  const parsedGames = parseAll(
    'first',
    all.map(({ uuid }) => byId.get(uuid)!),
  );
  return all.map((sample, i) => {
    const game = byId.get(sample.uuid)!;
    const parsed = parsedGames[i]!;
    return { ...sample, game, parsed, bookPlies: findOpening(parsed, book).bookPlies };
  });
}

/**
 * The broad set from scripts/collect.ts: every player in one game only, so splitting by game is
 * splitting by player. 30% are test games, picked by a fixed hash of the game.
 */
export function broadGames(): LoadedGame[] {
  const games = readLines<ChessComGame>(BROAD_FILE);
  const parsedGames = parseAll('broad', games);
  return games.map((game, i) => {
    const parsed = parsedGames[i]!;
    const set = hash(`${SEED}broad${game.uuid}`) % 10 < 3 ? 'test' : 'fit';
    return { uuid: game.uuid, set, game, parsed, bookPlies: findOpening(parsed, book).bookPlies };
  });
}

/**
 * 300 more games of the account, outside the first 600, for a last check of the Elo estimate. The
 * account's own rating was fitted on, but these games and most of their opponents were not.
 */
export async function ownGames(): Promise<LoadedGame[]> {
  const used = new Set((await samples()).map((sample) => sample.uuid));
  const games = (await allGames()).filter((g) => !used.has(g.uuid) && usable(g));
  const chosen = shuffled(games, (g) => g.uuid, 'own').slice(0, 300);
  const parsedGames = parseAll('own', chosen);
  return chosen.map((game, i) => {
    const parsed = parsedGames[i]!;
    const bookPlies = findOpening(parsed, book).bookPlies;
    return { uuid: game.uuid, set: 'test' as const, game, parsed, bookPlies };
  });
}

/** `--broad` on the command line picks the broad set instead of the first 600 games, `--own` the 300 more. */
export const OWN = process.argv.includes('--own');
export const BROAD = process.argv.includes('--broad');
/** The command line without flags. */
export const ARGS = process.argv.filter((arg) => !arg.startsWith('--'));
/** The broad-set games picked for chess.com's Game Review (scripts/review-sample.ts). */
export const REVIEW = process.argv.includes('--review');
/** `list` 2 is the 21 later games: a test for label rules that were chosen on the first 63. */
export function reviewGames(list: 1 | 2 = 1): LoadedGame[] {
  const file = `${CACHE}/review-games${list === 2 ? '-2' : ''}.csv`;
  const ids = new Set(readFileSync(file, 'utf8').match(/[0-9a-f-]{36}/g));
  return broadGames().filter((g) => ids.has(g.uuid));
}
/** The broad-set games that come with chess.com's accuracies. */
export const ACCURACIES = process.argv.includes('--accuracies');
export const broadWithAccuracies = () => broadGames().filter((g) => g.game.accuracies);
export const calibrationGames = async () => {
  if (REVIEW) return [...reviewGames(), ...reviewGames(2)];
  if (ACCURACIES) return broadWithAccuracies();
  return BROAD ? broadGames() : OWN ? ownGames() : sampleGames();
};

/** The games for judging labels. From the fit side, so the test games stay unseen. */
export const REFERENCE_GAMES = 19;
export const referenceGames = async () =>
  (await sampleGames()).filter((g) => g.set === 'fit').slice(0, REFERENCE_GAMES);
