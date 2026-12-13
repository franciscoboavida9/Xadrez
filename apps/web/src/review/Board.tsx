import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Chessboard, type PieceRenderObject } from 'react-chessboard';
import {
  boardFromFen,
  formatScore,
  squareIndex,
  toCappedCp,
  winPercentFromCp,
  type Score,
} from '@chess-review/core';
import { ClassIcon, classColor } from './classes';
import { PlayerBar } from './PlayerBar';
import type { ReviewController } from './useReview';

const files = import.meta.glob<string>('./pieces/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** cburnett set by Colin M.L. Burnett, GPLv2+. */
const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.slice(-6, -4),
    () => <img src={url} alt="" draggable={false} style={{ width: '100%', height: '100%' }} />,
  ]),
);

const coordinates = (color: string): CSSProperties => ({ color, fontSize: 12, fontWeight: 700 });

/** The board alone, with last-move highlight, class badge and arrows. */
export function Board({ ctl }: { ctl: ReviewController }) {
  const { current, retry, orientation, fen, screen } = ctl;
  const movable = retry?.status === 'waiting' || retry?.status === 'wrong';
  /** Square tapped first, for playing a move without dragging. */
  const [picked, setPicked] = useState<{ square: string; fen: string } | null>(null);
  const from = movable && picked?.fen === fen ? picked.square : null;
  // Read from our own position: during its slide animation the board still reports the old one.
  const canMove = (square: string | null) => {
    const piece = square && boardFromFen(fen)[squareIndex(square)];
    return Boolean(piece && piece.white === (fen.split(' ')[1] === 'w'));
  };
  const shown = screen === 'review' && !retry ? current : null;
  const type = shown?.review?.classification;

  const arrows = useMemo(() => {
    if (!shown) return [];
    const { move, review } = shown;
    const list = [{ startSquare: move.from, endSquare: move.to, color: 'var(--arrow-played)' }];
    const best = review?.bestMove?.uci;
    if (best && best !== move.uci && review?.classification !== 'book')
      list.push({
        startSquare: best.slice(0, 2),
        endSquare: best.slice(2, 4),
        color: 'var(--arrow-best)',
      });
    return list;
  }, [shown]);

  const squareStyles: Record<string, CSSProperties> = {};
  if (shown) {
    const tint = `color-mix(in srgb, ${type ? classColor(type) : 'var(--muted)'} 50%, transparent)`;
    for (const square of [shown.move.from, shown.move.to])
      squareStyles[square] = { backgroundImage: `linear-gradient(${tint} 0 0)` };
  }
  if (from) squareStyles[from] = { backgroundImage: 'linear-gradient(var(--board-picked) 0 0)' };
  const retryTint =
    retry?.status === 'wrong'
      ? 'var(--c-blunder)'
      : retry?.status === 'right'
        ? 'var(--c-best)'
        : null;

  return (
    <div
      data-testid="board"
      data-fen={fen}
      data-orientation={orientation}
      // Outside retry the pieces do nothing, so keep them out of the keyboard order.
      inert={!retry}
      style={{
        position: 'relative',
        borderRadius: 'var(--board-radius, 10px)',
        boxShadow: retryTint ? `0 0 0 4px ${retryTint}` : undefined,
      }}
    >
      <Chessboard
        options={{
          id: 'review',
          position: fen,
          pieces: PIECES,
          boardOrientation: orientation,
          allowDragging: movable,
          canDragPiece: ({ square }) => canMove(square),
          allowDrawingArrows: false,
          animationDurationInMs: 180,
          arrows,
          boardStyle: { borderRadius: 'var(--board-radius, 10px)', overflow: 'hidden' },
          lightSquareStyle: { backgroundColor: 'var(--board-light)' },
          darkSquareStyle: { backgroundColor: 'var(--board-dark)' },
          lightSquareNotationStyle: coordinates('var(--board-dark)'),
          darkSquareNotationStyle: coordinates('var(--board-light)'),
          squareStyles,
          onSquareClick: ({ square }) => {
            if (!movable) return;
            if (from && from !== square && ctl.tryMove(from, square)) setPicked(null);
            else setPicked(canMove(square) && from !== square ? { square, fen } : null);
          },
          onPieceDrop: ({ sourceSquare, targetSquare }) =>
            targetSquare ? ctl.tryMove(sourceSquare, targetSquare) : false,
        }}
      />
      {shown && type && (
        <SquareBadge square={shown.move.to} orientation={orientation}>
          <ClassIcon type={type} size={30} />
        </SquareBadge>
      )}
    </div>
  );
}

/** Pins something to the top-right corner of a square, kept inside the board. */
function SquareBadge({
  square,
  orientation,
  children,
}: {
  square: string;
  orientation: 'white' | 'black';
  children: ReactNode;
}) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const column = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return (
    <div
      style={{
        position: 'absolute',
        left: `${(column + 1) * 12.5}%`,
        top: `${row * 12.5}%`,
        transform: `translate(${column === 7 ? '-90%' : '-60%'}, ${row === 0 ? '-10%' : '-40%'})`,
        pointerEvents: 'none',
        filter: 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.45))',
        // Above the arrows.
        zIndex: 25,
      }}
    >
      {children}
    </div>
  );
}

/** White's share of the bar follows the win chance, so big advantages do not all look alike. */
export function EvalBar({ score, orientation }: { score: Score; orientation: 'white' | 'black' }) {
  const share =
    score.kind === 'mate'
      ? score.winner === 'white'
        ? 100
        : 0
      : winPercentFromCp(toCappedCp(score));
  const whiteAtBottom = orientation === 'white';
  const whiteAhead = share >= 50;
  return (
    <div
      role="img"
      aria-label={`Evaluation ${formatScore(score)}`}
      data-testid="eval-bar"
      style={{
        position: 'relative',
        width: 'var(--eval-bar-width, 26px)',
        flexShrink: 0,
        overflow: 'hidden',
        borderRadius: 'var(--eval-bar-radius, 8px)',
        background: 'var(--eval-black)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'var(--eval-white)',
          transformOrigin: whiteAtBottom ? 'bottom' : 'top',
          transform: `scaleY(${share / 100})`,
          transition: 'transform 300ms ease-out',
        }}
      />
      <span
        style={{
          position: 'absolute',
          insetInline: 0,
          [whiteAhead === whiteAtBottom ? 'bottom' : 'top']: 5,
          textAlign: 'center',
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: '-0.03em',
          color: whiteAhead ? 'var(--eval-black)' : 'var(--eval-white)',
        }}
      >
        {formatScore(score)
          .replace(/^[+-]/, '')
          .replace(/(\.\d)\d$/, '$1')}
      </span>
    </div>
  );
}

/** Eval bar, board and both player bars. Every design uses this as its board column. */
export function BoardPanel({ ctl }: { ctl: ReviewController }) {
  const bottom = ctl.orientation;
  const top = bottom === 'white' ? 'black' : 'white';
  return (
    <div style={{ display: 'grid', gap: 'var(--bar-gap, 10px)' }}>
      <PlayerBar ctl={ctl} color={top} />
      <div style={{ display: 'flex', gap: 'var(--eval-bar-gap, 8px)' }}>
        <EvalBar score={ctl.score} orientation={bottom} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <Board ctl={ctl} />
        </div>
      </div>
      <PlayerBar ctl={ctl} color={bottom} />
    </div>
  );
}
