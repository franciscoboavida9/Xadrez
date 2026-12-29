import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { playerPath } from '../library/games';
import { getSettings } from '../settings';
import { Icon } from './icons';

/** Bar on top of the panel: something on the left, a centred title, something on the right. */
export function PanelHead({
  title,
  left,
  right,
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="cl-head">
      <span>{left}</span>
      <h1>{title}</h1>
      <span>{right}</span>
    </header>
  );
}

/** To the user's games, or from a game to the page of the player it was opened from. */
export function BackToGames() {
  const player = useSearchParams()[0].get('player');
  return (
    <Link
      to={player ? playerPath(player, getSettings().username) : '/'}
      className="cl-tool"
      aria-label="Back"
      title="Back"
    >
      <Icon name="back" />
    </Link>
  );
}
