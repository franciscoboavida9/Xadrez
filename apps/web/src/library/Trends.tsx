import { useMemo } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { LibraryEntry } from './games';

const WINDOW = 10;
// Checked for contrast and colour-blind separation on the card background.
const ESTIMATE = '#2aa893';
const RATING = '#c98500';
const day = (time: number) =>
  new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

interface Point {
  index: number;
  time: number;
  opponent: string;
  accuracy: number;
  accuracyTrend: number;
  elo: number | null;
  eloTrend: number | null;
  rating: number | null;
}

/** Averages over the last few games: single games jump around too much to show a trend. */
function toPoints(entries: LibraryEntry[]): Point[] {
  const games = entries
    .flatMap((entry) => (entry.analysis ? [{ ...entry, analysis: entry.analysis }] : []))
    .sort((a, b) => a.game.playedAt - b.game.playedAt);
  const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  return games.map(({ game, color, analysis, elo }, index) => {
    const recent = games.slice(Math.max(0, index - WINDOW + 1), index + 1);
    const elos = recent.flatMap((g) => (g.elo ? [g.elo.mine] : []));
    return {
      index,
      time: game.playedAt,
      opponent: game[color === 'white' ? 'black' : 'white'].name,
      accuracy: analysis.summary.stats[color].accuracy,
      accuracyTrend: average(recent.map((g) => g.analysis.summary.stats[g.color].accuracy)),
      elo: elo?.mine ?? null,
      eloTrend: elos.length ? average(elos) : null,
      rating: game[color].rating,
    };
  });
}

export function Trends({ entries }: { entries: LibraryEntry[] }) {
  const points = useMemo(() => toPoints(entries), [entries]);
  if (points.length < 3)
    return <p className="card text-(--muted)">Trends appear once three games are analysed.</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Chart
        title="Accuracy"
        note={`Dots are games, the line is the average of the last ${WINDOW}`}
        points={points}
        unit="%"
        dots="accuracy"
        lines={[{ key: 'accuracyTrend', name: `average of last ${WINDOW}`, color: ESTIMATE }]}
      />
      <Chart
        title="Estimated Elo"
        note={`Average of the last ${WINDOW} games, next to your chess.com rating`}
        points={points}
        unit=""
        dots="elo"
        lines={[
          { key: 'eloTrend', name: 'estimated', color: ESTIMATE },
          { key: 'rating', name: 'chess.com rating', color: RATING },
        ]}
      />
    </div>
  );
}

type NumericKey = 'accuracy' | 'accuracyTrend' | 'elo' | 'eloTrend' | 'rating';

function Chart({
  title,
  note,
  points,
  unit,
  dots,
  lines,
}: {
  title: string;
  note: string;
  points: Point[];
  unit: string;
  dots: NumericKey;
  lines: { key: NumericKey; name: string; color: string }[];
}) {
  const show = (value: number | null) => (value === null ? '–' : `${Math.round(value)}${unit}`);
  const axis = { stroke: '#33424c', tick: { fill: '#a3b3bb', fontSize: 13 }, tickLine: false };
  return (
    <section className="card" aria-label={title}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-lg font-extrabold">{title}</h3>
        {lines.length > 1 && (
          <ul className="flex gap-4 text-sm">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center gap-2">
                <span className="h-[3px] w-5 rounded" style={{ background: line.color }} />
                {line.name}
              </li>
            ))}
          </ul>
        )}
        <p className="w-full text-sm text-(--muted)">{note}</p>
      </div>
      <ResponsiveContainer width="100%" height={230}>
        <ComposedChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="#2a373f" />
          <XAxis
            dataKey="index"
            type="number"
            domain={[0, 'dataMax']}
            allowDecimals={false}
            tickFormatter={(index: number) => {
              const point = points[index];
              return point ? day(point.time) : '';
            }}
            minTickGap={48}
            {...axis}
          />
          <YAxis domain={['auto', 'auto']} tickFormatter={show} axisLine={false} {...axis} />
          <Tooltip
            cursor={{ stroke: '#a3b3bb', strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-xl bg-(--bg) px-4 py-3 text-sm shadow-lg">
                  <p className="text-base font-extrabold">
                    {show(point[dots])} <span className="font-normal">this game</span>
                  </p>
                  {lines.map((line) => (
                    <p key={line.key} className="flex items-center gap-2">
                      <span className="h-[3px] w-4 rounded" style={{ background: line.color }} />
                      <strong>{show(point[line.key])}</strong> {line.name}
                    </p>
                  ))}
                  <p className="text-(--muted)">
                    vs {point.opponent}, {day(point.time)}
                  </p>
                </div>
              );
            }}
          />
          <Scatter dataKey={dots} fill={ESTIMATE} fillOpacity={0.4} isAnimationActive={false} />
          {lines.map((line) => (
            <Line
              key={line.key}
              dataKey={line.key}
              stroke={line.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </section>
  );
}
