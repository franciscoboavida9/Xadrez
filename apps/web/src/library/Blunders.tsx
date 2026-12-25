import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { MiniBoard, SquareBadge } from '../review/Board';
import { ClassIcon } from '../review/classes';
import { Icon } from '../review/icons';
import { useStacked } from '../stacked';
import { left } from './left';
import type { WorstBlunder } from './trend';

/** One blunder at a time: on a phone with a board of its own, else on the page's big one. */
export function Blunders({
  blunders,
  onShow,
}: {
  blunders: WorstBlunder[];
  /** For the big board: the blunder that is shown, and null at the end. */
  onShow: (blunder: WorstBlunder | null) => void;
}) {
  const stacked = useStacked();
  const [wanted, setWanted] = useState(left.blunder);
  // With another filter there can be fewer of them.
  const at = Math.min(wanted, blunders.length - 1);
  const blunder = blunders[at]!;
  useEffect(() => {
    onShow(blunder);
    return () => onShow(null);
  }, [blunder, onShow]);
  const { move, color, game } = blunder;
  const open = `/game/${game.id}?ply=${move.ply}`;
  const step = (by: 1 | -1, label: string) => (
    <button
      type="button"
      className="cl-tool"
      aria-label={label}
      title={label}
      disabled={!blunders[at + by]}
      onClick={() => {
        left.blunder = at + by;
        setWanted(at + by);
      }}
    >
      <Icon name={by === 1 ? 'next' : 'previous'} />
    </button>
  );
  return (
    <section className="cl-blunders">
      <h2>
        Worst blunders
        <span>
          {at + 1} / {blunders.length}
        </span>
      </h2>
      {stacked && (
        <Link to={open} className="board" aria-label={`Open ${move.san}`}>
          <MiniBoard move={move} orientation={color} />
          <SquareBadge square={move.to} orientation={color}>
            <ClassIcon type="blunder" size={28} />
          </SquareBadge>
        </Link>
      )}
      <div>
        {step(-1, 'Previous blunder')}
        <Link to={open} className="cl-btn">
          <ClassIcon type="blunder" size={24} />
          <strong>{move.san}</strong>
          <span>{game[color === 'white' ? 'black' : 'white'].name}</span>
        </Link>
        {step(1, 'Next blunder')}
      </div>
    </section>
  );
}
