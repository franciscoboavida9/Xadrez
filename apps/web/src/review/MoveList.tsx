import { useEffect, useMemo, useRef } from 'react';
import type { MoveReview, ParsedMove } from '@chess-review/core';
import { ClassIcon, classColor, CLASS_LABEL } from './classes';
import type { ReviewController } from './useReview';

/** Only moves worth noticing get a colour and an icon; the rest stay plain. */
const MARKED = new Set(['brilliant', 'great', 'best', 'inaccuracy', 'mistake', 'miss', 'blunder']);

/**
 * Two-column move list: number, White, Black. Never put text or engine lines between the moves.
 * Styled by the `.moves` rules in index.css and the CSS variables they use.
 */
export function MoveList({ ctl, iconSize = 20 }: { ctl: ReviewController; iconSize?: number }) {
  const { game, review, ply, jump } = ctl;
  const box = useRef<HTMLDivElement>(null);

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
        top: list.scrollTop + offset - list.clientHeight / 2 + active.clientHeight / 2,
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
  }, [ply]);

  const cell = (index: number | null) =>
    index === null ? (
      <span />
    ) : (
      <MoveCell
        move={game.moves[index]!}
        review={review.moves[index] ?? null}
        active={ply === index + 1}
        slowest={slowest}
        iconSize={iconSize}
        onClick={() => jump(index + 1)}
      />
    );
  return (
    <div className="moves" data-testid="move-list" ref={box}>
      {rows.map((row) => (
        <div className="moves-row" key={row.number}>
          <span className="moves-number">{row.number}.</span>
          {cell(row.white)}
          {cell(row.black)}
        </div>
      ))}
    </div>
  );
}

function MoveCell({
  move,
  review,
  active,
  slowest,
  iconSize,
  onClick,
}: {
  move: ParsedMove;
  /** Null while the analysis has not reached this move. */
  review: MoveReview | null;
  active: boolean;
  slowest: number;
  iconSize: number;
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
      <span className="move-icon" style={{ width: iconSize }}>
        {marked && <ClassIcon type={type} size={iconSize} />}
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
