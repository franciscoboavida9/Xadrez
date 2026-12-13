import { useMemo, useState, type PointerEvent } from 'react';
import { formatScore, toCappedCp, winPercentFromCp } from '@chess-review/core';
import { classColor, KEY_CLASSES } from './classes';
import type { ReviewController } from './useReview';

const W = 1000;
const H = 100;

/**
 * Clickable area chart of White's chances, with dots on key moments and a marker for "now". It
 * grows from left to right while the analysis runs.
 */
export function EvalGraph({ ctl, height = 96 }: { ctl: ReviewController; height?: number }) {
  const { game, review, ply, last, jump } = ctl;
  const [hover, setHover] = useState<number | null>(null);
  const points = useMemo(
    () =>
      review.evals.map((position, i) => {
        const score = position.lines[0].score;
        const white =
          score.kind === 'mate'
            ? score.winner === 'white'
              ? 100
              : 0
            : winPercentFromCp(toCappedCp(score));
        return { x: last ? (i / last) * W : 0, y: H - (white / 100) * H };
      }),
    [review, last],
  );
  const line = points.map((p) => `L${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const plyAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last)));
  };
  const dots = review.moves.filter((move) => KEY_CLASSES.includes(move.classification));
  const type = review.moves[ply - 1]?.classification;
  const marker = type ? classColor(type) : 'var(--muted)';
  const left = (p: number) => `${last ? (p / last) * 100 : 0}%`;
  const hovered = hover === null ? null : game.moves[hover - 1];
  const hoveredEval = hover === null ? null : review.evals[hover];

  return (
    <div
      data-testid="eval-graph"
      role="slider"
      tabIndex={0}
      aria-label="Evaluation over the game"
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={ply}
      aria-valuetext={`Move ${ply} of ${last}, evaluation ${formatScore(ctl.score)}`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(plyAt(event));
      }}
      onPointerMove={(event) => {
        const target = plyAt(event);
        setHover(target);
        if (event.buttons) jump(target);
      }}
      onPointerLeave={() => setHover(null)}
      style={{
        position: 'relative',
        height,
        flexShrink: 0,
        cursor: 'pointer',
        touchAction: 'none',
        borderRadius: 'var(--graph-radius, 10px)',
        background: 'var(--graph-black)',
      }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        width="100%"
        height="100%"
        style={{ display: 'block', borderRadius: 'inherit' }}
      >
        {points.length > 0 && (
          <path
            d={`M0,${H} ${line} L${points.at(-1)!.x},${H}Z`}
            style={{ fill: 'var(--graph-white)' }}
          />
        )}
        <line
          x1="0"
          x2={W}
          y1={H / 2}
          y2={H / 2}
          stroke="#8a9299"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div
        data-testid="graph-marker"
        style={{
          position: 'absolute',
          insetBlock: 0,
          left: left(ply),
          width: 3,
          marginLeft: -1.5,
          borderRadius: 3,
          background: marker,
        }}
      />
      {dots.map((move) => (
        <span
          key={move.ply}
          data-testid="graph-dot"
          style={{
            position: 'absolute',
            left: left(move.ply),
            top: `${Math.min(94, Math.max(6, points[move.ply]!.y))}%`,
            width: move.ply === ply ? 14 : 10,
            height: move.ply === ply ? 14 : 10,
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            background: classColor(move.classification),
            boxShadow: '0 0 0 2px rgb(0 0 0 / 0.35)',
            pointerEvents: 'none',
          }}
        />
      ))}
      {hover !== null && (
        <span
          style={{
            position: 'absolute',
            bottom: '100%',
            left: left(hover),
            transform: `translate(${hover < last * 0.15 ? '0' : hover > last * 0.85 ? '-100%' : '-50%'}, -6px)`,
            padding: '4px 10px',
            borderRadius: 8,
            background: '#15191d',
            color: '#fff',
            fontSize: 14,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          {hovered
            ? `${hovered.moveNumber}${hovered.color === 'white' ? '.' : '…'} ${hovered.san}`
            : 'Start'}{' '}
          {hoveredEval && formatScore(hoveredEval.lines[0].score)}
        </span>
      )}
    </div>
  );
}
