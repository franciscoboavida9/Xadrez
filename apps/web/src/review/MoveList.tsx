import { Fragment, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { GameReview, MoveReview, ParsedMove } from '@chess-review/core';
import { ClassIcon, classColor, CLASS_LABEL, MARKED } from './classes';
import { TryLine } from './SideLine';
import type { ReviewController } from './useReview';

const ICON_SIZE = 22;
const DOTS = <span className="moves-dots">…</span>;

/**
 * Two-column move list: number, White, Black. Between them only the lines the user tries, each in a
 * small row under the move it replaces. On phones all of it stands in one row that scrolls sideways.
 */
export function MoveList({
  ctl,
  open,
}: {
  ctl: ReviewController;
  /** Review of the open line. */
  open: GameReview | null;
}) {
  const { game, review, jump, side, tries } = ctl;
  /** While the user looks for a better move it stays at the one they try again. */
  const ply = ctl.place.retry?.ply ?? ctl.ply;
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

  // Keeps the current move in view, also when the list changes size. Never scrolls the page.
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const center = (behavior: ScrollBehavior) => {
      const active = list.querySelector<HTMLElement>('[aria-current="true"]');
      if (!active) {
        list.scrollTo({ top: 0, left: 0 });
        return;
      }
      const move = active.getBoundingClientRect();
      const { top, left } = list.getBoundingClientRect();
      // Kept between the ends of the list: Safari on an iPhone scrolls past them when asked to.
      const within = (to: number, end: number) => Math.max(0, Math.min(to, end));
      list.scrollTo({
        top: within(
          list.scrollTop + move.top - top - list.clientHeight / 2,
          list.scrollHeight - list.clientHeight,
        ),
        left: within(
          list.scrollLeft + move.left - left - (list.clientWidth - move.width) / 2,
          list.scrollWidth - list.clientWidth,
        ),
        behavior,
      });
    };
    center('smooth');
    let { clientHeight, clientWidth } = list;
    const observer = new ResizeObserver(() => {
      if (list.clientHeight === clientHeight && list.clientWidth === clientWidth) return;
      ({ clientHeight, clientWidth } = list);
      center('instant');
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
  /** The tries that leave the game at a position. */
  const under = (index: number | null) =>
    tries
      .filter((moves) => moves[0]!.ply - 1 === index)
      .map((moves) => (
        <TryLine key={moves.map((move) => move.uci).join()} ctl={ctl} moves={moves} open={open} />
      ));
  return (
    <div className="moves" data-testid="move-list" ref={box}>
      {rows.map((row) => {
        // The tries stand right under the move they replace, so White's splits its row in two.
        const white = under(row.white);
        const split = white.length > 0 && row.black !== null;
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
            {white}
            {split && line(DOTS, cell(row.black))}
            {under(row.black)}
            {row === rows.at(-1) && under(ctl.last)}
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
