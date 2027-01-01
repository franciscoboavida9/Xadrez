import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Chessboard,
  fenStringToPositionObject,
  type ChessboardOptions,
  type PieceRenderObject,
} from 'react-chessboard';
import {
  formatScore,
  movesFrom,
  PIECE_NAME,
  type ByColor,
  type Classification,
  type Color,
  type ParsedMove,
  type Score,
} from '@chess-review/core';
import { ClassIcon, classColor } from './classes';
import { whiteShare } from './useReview';
/** Lichess's "wood4" board. Credits are in CREDITS.md. */
import boardImage from './board.jpg';

const files = import.meta.glob<string>('./pieces/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** The board makes every piece a tab stop without a name; moves are made by mouse or touch only. */
const leaveTabOrder = (image: HTMLImageElement | null) =>
  image?.closest('[tabindex]')?.removeAttribute('tabindex');
/** Merida set by Armando Hernandez Marroquin, GPLv2+. */
const PIECES: PieceRenderObject = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [
    path.slice(-6, -4),
    () => (
      <img
        ref={leaveTabOrder}
        src={url}
        alt=""
        draggable={false}
        style={{ width: '100%', height: '100%' }}
      />
    ),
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

const LOOK = {
  id: 'review',
  pieces: PIECES,
  // The board's own arrows can stay half drawn, change colour with Shift, and mark no squares.
  allowDrawingArrows: false,
  animationDurationInMs: 180,
  // A click with a slightly moving hand is still a click.
  dragActivationDistance: 6,
  boardStyle: {
    borderRadius: 'var(--board-radius)',
    overflow: 'hidden',
    background: `url(${boardImage}) 0 0 / 100% 100%`,
  },
  // No scrolling from the board: the end of a swipe would count as a tap on its first square.
  squareStyle: { touchAction: 'none' },
  lightSquareStyle: { backgroundColor: 'transparent' },
  darkSquareStyle: { backgroundColor: 'transparent' },
  lightSquareNotationStyle: { color: 'var(--coordinate-on-light)' },
  darkSquareNotationStyle: { color: 'var(--coordinate-on-dark)' },
  numericNotationStyle: { ...coordinate, top: '5%', left: '5%' },
  alphaNotationStyle: { ...coordinate, bottom: '4%', right: '5%' },
} satisfies ChessboardOptions;

const fill = (color: string) => `linear-gradient(${color} 0 0)`;
const DOT =
  'radial-gradient(circle closest-side, var(--board-target) 32%, transparent calc(32% + 1px))';
const RING =
  'radial-gradient(circle closest-side, transparent 80%, var(--board-target) calc(80% + 1px) 97%, transparent 100%)';
const MARK =
  'radial-gradient(circle closest-side, transparent 78%, var(--arrow-drawn) calc(78% + 1px) 94%, transparent calc(94% + 1px))';

interface BoardProps {
  fen: string;
  orientation: Color;
  /** The move that led here: highlighted, with an arrow. */
  move: ParsedMove | null;
  /** Its label, shown as a badge; null for none. */
  type: Classification | null;
  /** The better or best move to draw as a green arrow (UCI). */
  best: string | null;
  /** A square to point at, or two (UCI). Empty for none. */
  hint?: string;
  /** Plays a move (UCI) in the position it was made in. Without it the board is inert. */
  onMove?: (uci: string, fen: string) => void;
}

/** Drawing it takes a while, and a live analysis renders the page often: hence the `memo`. */
export const Board = memo(function Board({
  fen,
  orientation,
  move,
  type,
  best,
  hint = '',
  onMove,
}: BoardProps) {
  const [shownFen, setShownFen] = useState(fen);
  /** The square of the piece that is about to move. */
  const [picked, setPicked] = useState<string | null>(null);
  /** A pawn move that waits for its new piece. */
  const [promoting, setPromoting] = useState<string | null>(null);
  /** The position after a drop: the piece is there already, so it must not slide. */
  const [dropped, setDropped] = useState<string | null>(null);
  /** What the user drew with the right mouse button: "e2e4" for an arrow, "e4e4" for a marked square. */
  const [drawn, setDrawn] = useState<string[]>([]);
  /** Where the right mouse button went down. */
  const drawnFrom = useRef<string | null>(null);
  useEffect(() => {
    // Comes after the square's own event, and also when the button is let go outside the board.
    const forget = () => {
      drawnFrom.current = null;
    };
    addEventListener('mouseup', forget);
    return () => removeEventListener('mouseup', forget);
  }, []);
  if (shownFen !== fen) {
    setShownFen(fen);
    setDrawn([]);
    setPicked(null);
    setPromoting(null);
    if (dropped !== fen) setDropped(null);
  }
  /**
   * The position for the library, a moment after ours. It sets its state again after each new position,
   * and that again. Moves that come before this has settled look like an endless loop to React. Not for a
   * dropped piece: it would be back on its old square for that moment.
   */
  const [settled, setSettled] = useState(fen);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(fen));
    return () => clearTimeout(timer);
  }, [fen]);
  const position = dropped === fen ? fen : settled;

  const arrows = useMemo(() => {
    const list = [];
    if (move)
      list.push({ startSquare: move.from, endSquare: move.to, color: 'var(--arrow-played)' });
    // Another promotion on the same squares has the same arrow, and the board needs unique ones.
    if (best && best.slice(0, 4) !== move?.uci.slice(0, 4))
      list.push({
        startSquare: best.slice(0, 2),
        endSquare: best.slice(2, 4),
        color: 'var(--arrow-best)',
      });
    for (const squares of drawn) {
      const [startSquare, endSquare] = [squares.slice(0, 2), squares.slice(2)];
      const taken = list.some((a) => a.startSquare === startSquare && a.endSquare === endSquare);
      if (startSquare !== endSquare && !taken)
        list.push({ startSquare, endSquare, color: 'var(--arrow-drawn)' });
    }
    return list;
  }, [move, best, drawn]);

  const squareStyles: Record<string, CSSProperties> = {};
  /** The last one painted is on top. */
  const paint = (square: string, image: string) => {
    const below = squareStyles[square]?.backgroundImage;
    squareStyles[square] = { backgroundImage: below ? `${image}, ${below}` : image };
  };
  if (move) {
    const color = type ? classColor(type) : 'var(--muted)';
    for (const square of [move.from, move.to])
      paint(square, fill(`color-mix(in srgb, ${color} 50%, transparent)`));
  }
  for (const squares of drawn)
    if (squares.slice(0, 2) === squares.slice(2)) paint(squares.slice(2), MARK);
  for (const square of hint.match(/../g) ?? []) paint(square, fill('var(--board-picked)'));
  if (picked) {
    paint(picked, fill('var(--board-picked)'));
    const targets = new Map(movesFrom(fen, picked).map(({ to, capture }) => [to, capture]));
    for (const [square, capture] of targets) paint(square, capture ? RING : DOT);
  }

  /** Returns whether it is a legal move. Our own FEN decides: the board's is behind while it slides. */
  const play = (from: string, to: string, drop = false) => {
    const [first, ...others] = movesFrom(fen, from).filter((legal) => legal.to === to);
    if (!first) return false;
    if (others.length > 0) setPromoting(from + to);
    else {
      if (drop) setDropped(first.fenAfter);
      onMove?.(first.uci, fen);
    }
    return true;
  };

  return (
    <div
      className="board"
      data-testid="board"
      data-fen={fen}
      data-orientation={orientation}
      inert={!onMove}
    >
      <div aria-hidden="true">
        <Chessboard
          options={{
            ...LOOK,
            position,
            boardOrientation: orientation,
            showAnimations: dropped !== fen,
            arrows,
            squareStyles,
            canDragPiece: ({ piece }) => piece.pieceType[0] === fen.split(' ')[1],
            onPieceDrag: ({ square }) => setPicked(square),
            // Never true: the board would then mix up its own state (castling, refused moves).
            onPieceDrop: ({ sourceSquare, targetSquare }) => {
              if (targetSquare) play(sourceSquare, targetSquare, true);
              return false;
            },
            onSquareMouseDown: ({ square }, { button }) => {
              drawnFrom.current = button === 2 ? square : null;
              if (button === 0 && drawn.length > 0) setDrawn([]);
            },
            // Doing it again takes it away.
            onSquareMouseUp: ({ square }, { button }) => {
              if (button !== 2 || !drawnFrom.current) return;
              const squares = drawnFrom.current + square;
              setDrawn(
                drawn.includes(squares)
                  ? drawn.filter((other) => other !== squares)
                  : [...drawn, squares],
              );
            },
            onSquareClick: ({ square }) => {
              if (picked && play(picked, square)) return;
              setPicked(square !== picked && movesFrom(fen, square).length > 0 ? square : null);
            },
          }}
        />
        {move && type && (
          <SquareBadge square={move.to} orientation={orientation}>
            <ClassIcon type={type} size="clamp(22px, 4.6cqw, 40px)" />
          </SquareBadge>
        )}
      </div>
      {promoting && (
        <PromotionPicker
          square={promoting.slice(2)}
          orientation={orientation}
          onPick={(piece) => onMove?.(promoting + piece, fen)}
          onCancel={() => setPromoting(null)}
        />
      )}
    </div>
  );
});

/** Column and row of a square on the screen, from the top left. */
function placeOf(square: string, orientation: Color): { column: number; row: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return orientation === 'white'
    ? { column: file, row: 7 - rank }
    : { column: 7 - file, row: rank };
}

/** The four pieces a pawn can become, on its file with the queen on the square it goes to. */
function PromotionPicker({
  square,
  orientation,
  onPick,
  onCancel,
}: {
  square: string;
  orientation: Color;
  onPick: (piece: string) => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onCancel();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Tells the page's own shortcuts that this Escape is used.
      event.preventDefault();
      onCancel();
    };
    addEventListener('pointerdown', onPress);
    addEventListener('keydown', onKey, true);
    return () => {
      removeEventListener('pointerdown', onPress);
      removeEventListener('keydown', onKey, true);
    };
  }, [onCancel]);
  const { column, row } = placeOf(square, orientation);
  const color = square[1] === '8' ? 'w' : 'b';
  return (
    <div
      ref={box}
      className="promotion"
      role="group"
      aria-label="Promote to"
      style={{ left: `${column * 12.5}%`, [row === 0 ? 'top' : 'bottom']: 0 }}
      data-from-bottom={row !== 0}
    >
      {(['q', 'n', 'r', 'b'] as const).map((piece) => (
        <button
          key={piece}
          type="button"
          aria-label={PIECE_NAME[piece]}
          onClick={() => onPick(piece)}
        >
          <img src={files[`./pieces/${color}${piece.toUpperCase()}.svg`]} alt="" />
        </button>
      ))}
    </div>
  );
}

/** Pins something to the top-right corner of a square, kept inside the board. */
export function SquareBadge({
  square,
  orientation,
  children,
}: {
  square: string;
  orientation: Color;
  children: ReactNode;
}) {
  const { column, row } = placeOf(square, orientation);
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

/** A picture of the board after a move, for whoever does not read the notation. */
export function MiniBoard({ move, orientation }: { move: ParsedMove; orientation: Color }) {
  const at = (square: string): CSSProperties => {
    const { column, row } = placeOf(square, orientation);
    return { left: `${column * 12.5}%`, top: `${row * 12.5}%` };
  };
  return (
    <div className="mini-board" style={{ backgroundImage: `url(${boardImage})` }}>
      {[move.from, move.to].map((square) => (
        <span key={square} style={at(square)} />
      ))}
      {Object.entries(fenStringToPositionObject(move.fenAfter, 8, 8)).map(
        ([square, { pieceType }]) => (
          <img key={square} src={files[`./pieces/${pieceType}.svg`]} alt="" style={at(square)} />
        ),
      )}
    </div>
  );
}

/**
 * White's share of the bar follows the win chance, so big advantages do not all look alike. It stands
 * next to the board, and on phones it lies above it.
 */
function EvalBar({ score, orientation }: { score: Score; orientation: Color }) {
  const share = whiteShare(score);
  return (
    <div
      role="img"
      aria-label={`Evaluation ${formatScore(score)}`}
      data-testid="eval-bar"
      className="eval-bar"
      data-orientation={orientation}
      data-ahead={share >= 50 ? 'white' : 'black'}
      style={{ '--share': share / 100 } as CSSProperties}
    >
      <span>
        {formatScore(score)
          .replace(/^[+-]/, '')
          .replace(/(\.\d)\d$/, '$1')}
      </span>
    </div>
  );
}

interface BoardPanelProps extends BoardProps {
  score: Score;
  /** The players, above and below the board. Phones have no room for them. */
  bars?: ByColor<ReactNode>;
  onMove?: (uci: string) => void;
}

/** The left side of the page: eval bar, board and both player bars. */
export function BoardPanel({ score, bars, onMove, ...board }: BoardPanelProps) {
  const bottom = board.orientation;
  const latest = useRef({ fen: board.fen, onMove });
  useEffect(() => {
    latest.current = { fen: board.fen, onMove };
  });
  // Always the same function, so the board is not drawn again. A drag ends with the position it
  // started in: if the game has moved on since, it is refused.
  const play = useCallback((uci: string, fen: string) => {
    if (fen === latest.current.fen) latest.current.onMove?.(uci);
  }, []);
  return (
    <div className="board-panel">
      {bars?.[bottom === 'white' ? 'black' : 'white']}
      <div className="board-row">
        <EvalBar score={score} orientation={bottom} />
        <div className="board-box">
          <Board {...board} onMove={onMove && play} />
        </div>
      </div>
      {bars?.[bottom]}
    </div>
  );
}
