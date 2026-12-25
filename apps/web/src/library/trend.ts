import type { Color } from '@chess-review/core';
import type { QueueState } from '../analysis/queue';
import type { GameInfo } from '../storage';
import { colorOf } from './games';
import type { Blunder, GameNumbers } from './result';

/** Games in an average. */
const LAST = 10;
/** Fewer games than this say nothing about how it was before. */
const LEAST_BEFORE = 5;

export type Figure = 'accuracy' | 'elo';

/** One player's side of an analysed game. */
export interface Played {
  game: GameInfo;
  color: Color;
  accuracy: number;
  elo: number;
  rating: number | null;
}

/** The games for the charts, oldest first. Games that are too short for an Elo are left out. */
export function playedGames(
  games: GameInfo[],
  results: ReadonlyMap<string, GameNumbers | null>,
  username: string,
): Played[] {
  return games
    .flatMap((game) => {
      const color = colorOf(game, username);
      const result = results.get(game.id);
      const elo = color && result?.elo[color];
      if (!color || !result || result.tooShort || !elo) return [];
      return [{ game, color, accuracy: result.accuracy[color], elo, rating: game[color].rating }];
    })
    .sort((a, b) => a.game.playedAt - b.game.playedAt);
}

/** For every value the average of the last ten up to it. Null where there is nothing to average. */
export const averages = (values: (number | null)[]): (number | null)[] =>
  values.map((_, i) => {
    const last = values.slice(Math.max(0, i - LAST + 1), i + 1).filter((value) => value !== null);
    return last.length ? last.reduce((sum, value) => sum + value, 0) / last.length : null;
  });

/** The average now, and how far it is from the one ten games ago; null with too few games then. */
export function figureOf(values: number[]): { now: number; change: number | null } {
  const line = averages(values) as number[];
  const now = line.at(-1)!;
  const before = line.length - 1 - LAST;
  return { now, change: before + 1 >= LEAST_BEFORE ? now - line[before]! : null };
}

export interface WorstBlunder extends Blunder {
  game: GameInfo;
  color: Color;
}

/** The player's worst blunders, at most one of each game. Of equal ones the newest comes first. */
export function worstBlunders(
  games: GameInfo[],
  results: ReadonlyMap<string, GameNumbers | null>,
  username: string,
  count: number,
): WorstBlunder[] {
  return games
    .flatMap((game) => {
      const color = colorOf(game, username);
      const blunder = color && results.get(game.id)?.blunder[color];
      return blunder ? [{ ...blunder, game, color }] : [];
    })
    .sort((a, b) => b.loss - a.loss || b.game.playedAt - a.game.playedAt)
    .slice(0, count);
}

/** Minutes until the queue is done. `first` is the guess, in seconds per game, before any is done. */
export function minutesLeft(
  { waiting, done, seconds }: Pick<QueueState, 'waiting' | 'done' | 'seconds'>,
  first: number,
): number {
  // The guess counts as two games, so that a very short first one does not say much.
  const each = (2 * first + seconds) / (2 + done);
  return Math.max(1, Math.round((waiting.length * each) / 60));
}
