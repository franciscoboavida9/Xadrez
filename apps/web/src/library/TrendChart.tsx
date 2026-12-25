import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { dayOf } from './games';
import { averages, type Figure, type Played } from './trend';

const H = 184;
const TOP = 10;
const BOTTOM = 26;
/** Room for the numbers on the left, and for half a dot on both sides of the games. */
const LEFT = 40;
const DOT = 4;

/** The distance between round numbers on the scale. */
const STEP: Record<Figure, number> = { accuracy: 10, elo: 100 };

/**
 * A dot for each game and a line for the average of the last ten. The Elo has the real rating next
 * to it, averaged in the same way. Drawn at its real width, so the numbers keep their size.
 */
export function TrendChart({ played, figure }: { played: Played[]; figure: Figure }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  const [picked, setPicked] = useState<number | null>(null);

  const values = played.map((game) => game[figure]);
  const average = averages(values);
  const rating = figure === 'elo' ? averages(played.map((game) => game.rating)) : [];
  const all = [...values, ...rating.filter((value) => value !== null)];
  const step = STEP[figure];
  const low = Math.floor(Math.min(...all) / step) * step;
  const high = Math.max(low + step, Math.ceil(Math.max(...all) / step) * step);

  const last = played.length - 1;
  const span = width - LEFT - 2 * DOT;
  const x = (i: number) => LEFT + DOT + (last ? i / last : 0.5) * span;
  const y = (value: number) => TOP + ((high - value) / (high - low)) * (H - TOP - BOTTOM);
  const path = (line: (number | null)[]) =>
    line
      .flatMap((value, i) => (value === null ? [] : [`${x(i).toFixed(1)},${y(value).toFixed(1)}`]))
      .join(' ');

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const from = event.clientX - event.currentTarget.getBoundingClientRect().left - LEFT - DOT;
    setPicked(Math.max(0, Math.min(last, Math.round((from / span) * last))));
  };
  const at = picked === null ? undefined : played[picked];
  return (
    <>
      <div
        ref={box}
        className="cl-trend"
        style={{ height: H }}
        onPointerDown={pick}
        onPointerMove={pick}
        // A finger always leaves; what it asked for stays.
        onPointerLeave={({ pointerType }) => pointerType === 'mouse' && setPicked(null)}
      >
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label={`The last ${played.length} games`}>
            {[low, (low + high) / 2, high].map((value) => (
              <g key={value}>
                <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} stroke="var(--line)" />
                <text x={LEFT - 8} y={y(value) + 5} textAnchor="end">
                  {value}
                </text>
              </g>
            ))}
            {values.map((value, i) => (
              <circle key={played[i]!.game.id} cx={x(i)} cy={y(value)} r="3" />
            ))}
            <polyline points={path(rating)} stroke="var(--muted)" />
            <polyline points={path(average)} stroke="var(--accent)" />
            <text x={LEFT} y={H - 5}>
              {dayOf(played[0]!.game)}
            </text>
            {last > 0 && (
              <text x={width} y={H - 5} textAnchor="end">
                {dayOf(played[last]!.game)}
              </text>
            )}
            {at && (
              <line x1={x(picked!)} x2={x(picked!)} y1={TOP} y2={H - BOTTOM} stroke="var(--text)" />
            )}
          </svg>
        )}
        {at && (
          // Pushed to the left by as much of its width as is left of the line: never outside.
          <span
            className="cl-trend-tip"
            style={{
              left: x(picked!),
              translate: `${(-100 * x(picked!)) / width}%`,
            }}
          >
            <strong>{at[figure].toFixed(figure === 'accuracy' ? 1 : 0)}</strong>{' '}
            {at.game[at.color === 'white' ? 'black' : 'white'].name}, {dayOf(at.game)}
          </span>
        )}
      </div>
      <p className="cl-legend">
        {figure === 'elo' && (
          <>
            <i />
            Elo
            <i data-line="rating" />
            Rating
          </>
        )}
      </p>
    </>
  );
}
