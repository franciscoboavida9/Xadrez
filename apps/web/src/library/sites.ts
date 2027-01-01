import { getSettings, useSettings, type Settings } from '../settings';
import type { GameInfo } from '../storage';
import type { Color } from '@chess-review/core';

/** Where games come from. */
export const SITES = {
  chesscom: { label: 'chess.com', logo: '/chesscom.png' },
  lichess: { label: 'Lichess', logo: '/lichess.svg' },
} as const;
export type Site = keyof typeof SITES;
export const SITE_KEYS = Object.keys(SITES) as Site[];

/**
 * A player is a name on one site, and the same name can be somebody else on the other. So players of
 * Lichess are called "lichess:name" in the app, and those of chess.com by their name alone, like in
 * everything that was saved before there was Lichess.
 */
const PREFIX = 'lichess:';
export const playerOn = (site: Site, name: string): string =>
  site === 'lichess' && name ? PREFIX + name : name;
export const siteOf = (player: string): Site =>
  player.toLowerCase().startsWith(PREFIX) ? 'lichess' : 'chesscom';
export const nameOf = (player: string): string =>
  siteOf(player) === 'lichess' ? player.slice(PREFIX.length) : player;

/** The user on the site that is chosen, or '' before there is a name. */
const ownPlayer = ({ site, ...names }: Settings): string =>
  playerOn(site, site === 'lichess' ? names.lichess : names.username);
export const getOwnPlayer = () => ownPlayer(getSettings());
export const useOwnPlayer = () => ownPlayer(useSettings());

/** The player of a game on the site it is from. Null for the computer, or somebody without an account. */
export function playerIn(game: Pick<GameInfo, 'source' | 'url' | Color>, color: Color) {
  const { name } = game[color];
  if (game.source === 'lichess') return name.includes(' ') ? null : playerOn('lichess', name);
  return game.source === 'chesscom' || game.url?.includes('chess.com/') ? name : null;
}
