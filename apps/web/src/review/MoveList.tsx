import { Fragment, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { GameReview, MoveReview, ParsedMove } from '@chess-review/core';
import { ClassIcon, classColor, CLASS_LABEL, MARKED } from './classes';
import { TryLine } from './SideLine';
import type { ReviewController } from './useReview';

const ICON_SIZE = 22;
const DOTS = <span className="moves-dots">…</span>;

/**
 * Two-column move list: number, White, Black. Between them only the lines the user tries, each in a
 * small row under the move it replaces.
 */
export function MoveList({
  ctl,
  open,
}: {
  ctl: ReviewController;
  /** Review of the open line. */
  open: GameReview | null;
}) {
  const { game, review, ply, jump, side, tries } = ctl;
  const box = useRef<HTMLDivElement>(null);
  /** The game's move to mark: none while a move of a line is marked instead. */
  const marked = !side ? ply : side.at ? null : side.start;

  const rows = useMemo(() => {
    const list: { number: number; white: number | null; black: number | null }[] = [];
    game.moves.forEach((move, i) => {
      if (move.color === 'white' || list.length === 0)
        list.push({ number: move.moveNumber, white: null, black: null });
      list.at(-1)![move.color] = i;
    });
    return list;
  }, [game]);
  const slowest = useMemo(
    () => Math.max(1, ...game.moves.map((move) => move.timeSpent ?? 0)),
    [game],
  );

  // Keeps the current move in view, also when the list changes height. Never scrolls the page.
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const center = (behavior: ScrollBehavior) => {
      const active = list.querySelector<HTMLElement>('[aria-current="true"]');
      if (!active) {
        list.scrollTo({ top: 0 });
        return;
      }
      const offset = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
      list.scrollTo({
        top:
          list.scrollTop +
          offset -
          Math.min(list.clientHeight / 2, innerWidth < 1024 ? 4 : Infinity),
        behavior,
      });
    };
    center('smooth');
    const { clientHeight } = list;
    const observer = new ResizeObserver(() => {
      if (list.clientHeight !== clientHeight) center('instant');
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [ply, side?.moves, side?.at]);

  const cell = (index: number | null) =>
    index === null ? (
      <span />
    ) : (
      <MoveCell
        move={game.moves[index]!}
        review={review.moves[index] ?? null}
        active={marked === index + 1}
        slowest={slowest}
        onClick={() => jump(index + 1)}
      />
    );
  return (
    <div className="moves" data-testid="move-list" ref={box}>
      {rows.map((row) => {
        // The tries stand right under the move they replace, so White's splits its row in two.
        const here = tries[0] && tries[0][0]!.ply - 1;
        const end = here === ctl.last && row === rows.at(-1);
        const split = here === row.white && row.black !== null;
        const line = (white: ReactNode, black: ReactNode) => (
          <div className="moves-row" data-alt={row.number % 2 === 1}>
            <span className="moves-number">{row.number}.</span>
            {white}
            {black}
          </div>
        );
        return (
          <Fragment key={row.number}>
            {line(cell(row.white), split ? DOTS : cell(row.black))}
            {here !== undefined &&
              (here === row.white || here === row.black || end) &&
              tries.map((moves) => (
                <TryLine
                  key={moves.map((move) => move.uci).join()}
                  ctl={ctl}
                  moves={moves}
                  open={open}
                />
              ))}
            {split && line(DOTS, cell(row.black))}
          </Fragment>
        );
      })}
    </div>
  );
}

function MoveCell({
  move,
  review,
  active,
  slowest,
  onClick,
}: {
  move: ParsedMove;
  /** Null while the analysis has not reached this move. */
  review: MoveReview | null;
  active: boolean;
  slowest: number;
  onClick: () => void;
}) {
  const type = review?.classification;
  const marked = type && MARKED.has(type);
  const time = move.timeSpent === null ? null : `${move.timeSpent}s`;
  return (
    <button
      type="button"
      className="move"
      aria-current={active}
      aria-label={[move.san, type && CLASS_LABEL[type], time].filter(Boolean).join(', ')}
      title={time ?? undefined}
      onClick={onClick}
      style={marked ? { color: classColor(type) } : undefined}
    >
      <span className="move-icon" style={{ width: ICON_SIZE }}>
        {marked && <ClassIcon type={type} size={ICON_SIZE} />}
      </span>
      <span className="move-san">{move.san}</span>
      {move.timeSpent !== null && (
        <span className="move-time" aria-hidden="true">
          <span style={{ width: `${Math.max(4, (move.timeSpent / slowest) * 100)}%` }} />
        </span>
      )}
    </button>
  );
}
