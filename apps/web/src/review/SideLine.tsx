import { useState, type CSSProperties } from 'react';
import type { Color, GameReview, ParsedMove } from '@chess-review/core';
import { useLineReview } from '../analysis/useLineReview';
import { MiniBoard } from './Board';
import { classColor, MARKED } from './classes';
import { numbered, type ReviewController } from './useReview';

/** A line the user tried. It keeps its colours after they leave it. */
export function TryLine({
  ctl,
  moves,
  open,
}: {
  ctl: ReviewController;
  moves: ParsedMove[];
  /** Review of the open line. */
  open: GameReview | null;
}) {
  const at = ctl.side?.moves === moves ? ctl.side.at : null;
  const own = useLineReview(ctl, at === null ? moves : null);
  return (
    <SideLine
      moves={moves}
      at={at ?? 0}
      review={at === null ? (own?.review ?? null) : open}
      orientation={ctl.orientation}
      onPick={(to) => ctl.showLine(moves, to)}
    />
  );
}

/** Side of the picture shown for a move under the mouse, and its distance to the move. */
const PICTURE = 208;
const GAP = 6;

/**
 * A line off the game in one small row: only colours, as in the list of the game's moves. The mouse
 * on a move shows the board after it.
 */
export function SideLine({
  moves,
  at,
  review,
  orientation,
  onPick,
}: {
  moves: ParsedMove[];
  /** How many of its moves are on the board. */
  at: number;
  /** Of the whole game with this line in it. */
  review: GameReview | null;
  orientation: Color;
  onPick: (at: number) => void;
}) {
  const [hovered, setHovered] = useState<{ index: number; box: DOMRect } | null>(null);
  const move = hovered && moves[hovered.index];
  // The engine's new line can be shorter: a button that is gone never tells that the mouse left it.
  if (hovered && !move) setHovered(null);
  return (
    <div className="moves-side">
      {moves.map((move, i) => {
        const type = review?.moves[move.ply - 1]?.classification;
        return (
          <button
            key={i}
            type="button"
            aria-current={at === i + 1}
            style={type && MARKED.has(type) ? { color: classColor(type) } : undefined}
            // Not on entering: a new line that slides under a resting mouse must not open it.
            onPointerMove={({ pointerType, currentTarget }) => {
              if (pointerType === 'mouse' && hovered?.index !== i)
                setHovered({ index: i, box: currentTarget.getBoundingClientRect() });
            }}
            onPointerLeave={() => setHovered(null)}
            onClick={() => {
              setHovered(null);
              onPick(i + 1);
            }}
          >
            {(i === 0 || move.color === 'white') && (
              <small>{numbered(move).slice(0, -move.san.length)}</small>
            )}
            {move.san}
          </button>
        );
      })}
      {move && (
        <div className="moves-picture" style={placed(hovered.box)}>
          <MiniBoard move={move} orientation={orientation} />
        </div>
      )}
    </div>
  );
}

/** Under the move, or above it where the window ends; never over its sides. */
function placed({ left, width, top, bottom }: DOMRect): CSSProperties {
  const under = bottom + GAP + PICTURE <= innerHeight;
  return {
    width: PICTURE,
    top: under ? bottom + GAP : top - GAP - PICTURE,
    left: Math.max(GAP, Math.min(innerWidth - PICTURE - GAP, left + width / 2 - PICTURE / 2)),
  };
}
