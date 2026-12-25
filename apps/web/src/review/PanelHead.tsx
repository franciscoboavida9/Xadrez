import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { left } from '../library/left';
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

export const BackToGames = () => (
  <Link to={left.path} className="cl-tool" aria-label="Back to my games" title="Back to my games">
    <Icon name="back" />
  </Link>
);
