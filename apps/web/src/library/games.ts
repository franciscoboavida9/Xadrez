import type { Color, TimeClass } from '@chess-review/core';
import type { GameInfo } from '../storage';
import { nameOf, siteOf } from './sites';

const lower = (name: string) => name.trim().toLowerCase();
export const samePlayer = (a: string, b: string): boolean => lower(a) === lower(b);

/** The page with a player's games, see `playerOn`. The user's own is the start page. */
export const playerPath = (player: string, username: string): string => {
  if (samePlayer(player, username)) return '/';
  const site = siteOf(player) === 'lichess' ? 'lichess/' : '';
  return `/player/${site}${encodeURIComponent(nameOf(player))}`;
};

/** A game's page, seen from the side of the player whose page leads there. */
export const gamePath = (id: string, player: string, username: string): string =>
  `/game/${id}${samePlayer(player, username) ? '' : `?player=${encodeURIComponent(player)}`}`;

/** The colour a player had, or null if they were not in this game. In a pasted one only the name counts. */
export function colorOf(game: GameInfo, player: string): Color | null {
  if (game.source !== 'pgn' && game.source !== siteOf(player)) return null;
  const name = nameOf(player);
  if (samePlayer(game.white.name, name)) return 'white';
  if (samePlayer(game.black.name, name)) return 'black';
  return null;
}

/** Which games to show. Null shows all of them. */
export interface GameFilter {
  speed: TimeClass | null;
  color: Color | null;
  /** An `openingGroup`. */
  opening: string | null;
}
export const NO_FILTER: GameFilter = { speed: null, color: null, opening: null };

export const matches = (game: GameInfo, filter: GameFilter, username: string): boolean =>
  (!filter.speed || game.timeClass === filter.speed) &&
  (!filter.color || colorOf(game, username) === filter.color) &&
  (!filter.opening || openingGroup(game.opening) === filter.opening);

/**
 * The first part of an opening's name, which the sites give with every variation: "Caro Kann
 * Defense Exchange Variation" is a "Caro Kann Defense", and on Lichess "Ruy Lopez: Berlin Defense" a
 * "Ruy Lopez". Null if there is no name.
 */
export function openingGroup(opening: string | null): string | null {
  // What chess.com calls a game without an opening.
  if (!opening || opening === 'Undefined') return null;
  const name = opening.split(':')[0]!;
  return /^.+?\b(Defense|Opening|Game|Gambit|Attack|System)\b/.exec(name)?.[0] ?? name;
}

/** The opening groups of these games, by name. */
export const openingGroups = (games: GameInfo[]): string[] =>
  [...new Set(games.map((game) => openingGroup(game.opening)))]
    .filter((group) => group !== null)
    .sort();

export type Outcome = 'win' | 'loss' | 'draw' | 'unknown';
export function outcomeFor(game: GameInfo, color: Color): Outcome {
  if (game.result === '*') return 'unknown';
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (color === 'white') ? 'win' : 'loss';
}

// Made once: `toLocaleDateString` makes one for every date, and a long list then takes 0.2 s to draw.
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DAY_AND_YEAR = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
/** The day it was played: "22 Dec", with the year when that is not this one. */
export function dayOf(game: GameInfo): string {
  const thisYear = new Date(game.playedAt).getFullYear() === new Date().getFullYear();
  return (thisYear ? DAY : DAY_AND_YEAR).format(game.playedAt);
}

export function formatTimeControl(timeControl: string | null): string {
  if (!timeControl) return '';
  const daily = /^1\/(\d+)$/.exec(timeControl);
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400);
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  const [base = '', increment] = timeControl.split('+');
  const seconds = Number(base);
  if (seconds % 60) return increment ? `${seconds}s+${increment}` : `${seconds}s`;
  return increment ? `${seconds / 60}+${increment}` : `${seconds / 60} min`;
}
