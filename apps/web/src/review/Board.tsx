import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { Chessboard, type PieceRenderObject } from 'react-chessboard';
import {
  formatScore,
  toCappedCp,
  winPercentFromCp,
  type ByColor,
  type Color,
  type Score,
} from '@chess-review/core';
import { ClassIcon, classColor } from './classes';
import type { ReviewController } from './useReview';
/** Lichess's "wood4" board. Credits are in README.md. */
import boardImage from './board.jpg';

const files = import.meta.glob<string>('./pieces/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Merida set by Armando Hernandez Marroquin, GPLv2+. */
const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.slice(-6, -4),
    () => <img src={url} alt="" draggable={false} style={{ width: '100%', height: '100%' }} />,
  ]),
);

/** Coordinates grow with the board, as on chess.com. */
const coordinate: CSSProperties = {
  position: 'absolute',
  fontSize: 'max(11px, 2.3cqw)',
  fontWeight: 600,
  lineHeight: 1,
  userSelect: 'none',
};

interface BoardProps {
  fen: string;
  orientation: Color;
  /** The move that led here, drawn with its highlight, badge and arrows. */
  shown: ReviewController['current'];
}

function Board({ fen, orientation, shown }: BoardProps) {
  const type = shown?.review?.classification;

  const arrows = useMemo(() => {
    if (!shown) return [];
    const { move, review } = shown;
    const list = [{ startSquare: move.from, endSquare: move.to, color: 'var(--arrow-played)' }];
    const best = review?.bestMove?.uci;
    // Another promotion on the same squares has the same arrow, and the board needs unique ones.
    if (best && best.slice(0, 4) !== move.uci.slice(0, 4) && review?.classification !== 'book')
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

  return (
    <div
      data-testid="board"
      data-fen={fen}
      data-orientation={orientation}
      // The pieces do nothing, so keep them out of the keyboard order.
      inert
      style={{ position: 'relative', containerType: 'inline-size' }}
    >
      <Chessboard
        options={{
          id: 'review',
          position: fen,
          pieces: PIECES,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          animationDurationInMs: 180,
          arrows,
          boardStyle: {
            borderRadius: 'var(--board-radius)',
            overflow: 'hidden',
            background: `url(${boardImage}) 0 0 / 100% 100%`,
          },
          lightSquareStyle: { backgroundColor: 'transparent' },
          darkSquareStyle: { backgroundColor: 'transparent' },
          lightSquareNotationStyle: { color: 'var(--coordinate-on-light)' },
          darkSquareNotationStyle: { color: 'var(--coordinate-on-dark)' },
          numericNotationStyle: { ...coordinate, top: '5%', left: '5%' },
          alphaNotationStyle: { ...coordinate, bottom: '4%', right: '5%' },
          squareStyles,
        }}
      />
      {shown && type && (
        <SquareBadge square={shown.move.to} orientation={orientation}>
          <ClassIcon type={type} size="clamp(22px, 4.6cqw, 40px)" />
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
  orientation: Color;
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
function EvalBar({ score, orientation }: { score: Score; orientation: Color }) {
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
        width: 'var(--eval-bar-width)',
        flexShrink: 0,
        overflow: 'hidden',
        borderRadius: 'var(--board-radius)',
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

interface BoardPanelProps extends BoardProps {
  score: Score;
  bars: ByColor<ReactNode>;
}

/** The left side of the page: eval bar, board and both player bars. */
export function BoardPanel({ score, bars, ...board }: BoardPanelProps) {
  const bottom = board.orientation;
  return (
    <div className="board-panel">
      {bars[bottom === 'white' ? 'black' : 'white']}
      <div className="board-row">
        <EvalBar score={score} orientation={bottom} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <Board {...board} />
        </div>
      </div>
      {bars[bottom]}
    </div>
  );
}
