import { useState, type ReactNode } from 'react';
import { CLASSIFICATIONS, type Color } from '@chess-review/core';
import { formatTimeControl, outcomeFor } from '../../../library/games';
import { useProfile } from '../../../library/profiles';
import { ClassIcon, CLASS_LABEL, classColor, summaryClasses } from '../../classes';
import { Avatar } from '../../PlayerBar';
import type { ReviewController } from '../../useReview';
import { AccuracyRing } from './AccuracyRing';
import { Graph } from './Graph';
import { ChevronDown } from './icons';

/** My side is teal and the opponent's is blue, on the rings and the rating tiles. */
const SIDE = {
  left: { ink: 'var(--accent)', soft: 'var(--accent-soft)', track: 'var(--accent-track)' },
  right: { ink: 'var(--opponent)', soft: 'var(--opponent-soft)', track: 'var(--opponent-track)' },
};
const SIDES = ['left', 'right'] as const;
type Side = (typeof SIDES)[number];

/**
 * Screen 1: the whole game at a glance, read from top to bottom. It is on screen while the
 * analysis still runs: everything keeps its place and only the numbers fill in.
 */
export function Summary({ ctl }: { ctl: ReviewController }) {
  const { done, percent } = ctl.analysis;
  return (
    <div className="library-panel">
      <h1 className="sr-only">Game summary</h1>
      <div className="library-scroll">
        <Overview ctl={ctl} />
        <Counts ctl={ctl} />
        <Ratings ctl={ctl} />
      </div>
      <div className="library-dock">
        <button
          type="button"
          className={`library-button start ${done ? 'primary' : 'raised'}`}
          onClick={ctl.startReview}
        >
          {done ? 'Start Review' : `Start now · ${Math.round(percent)}%`}
        </button>
      </div>
    </div>
  );
}

/** Players, accuracy and the eval graph. */
function Overview({ ctl }: { ctl: ReviewController }) {
  const { record, left, right, review, me } = ctl;
  const outcome = outcomeFor(record, left);
  const score = { win: '1 – 0', loss: '0 – 1', draw: '½ – ½', unknown: 'vs' }[outcome];
  const verdict = {
    win: me ? 'You won' : 'White won',
    loss: me ? 'You lost' : 'Black won',
    draw: 'Draw',
    unknown: '',
  }[outcome];
  const ring = (side: Side) => {
    const { accuracy, moves } = review.stats[ctl[side]];
    const { ink, track } = SIDE[side];
    return (
      <AccuracyRing
        value={moves > 0 ? accuracy : null}
        provisional={!ctl.analysis.done}
        ink={ink}
        track={track}
      />
    );
  };
  return (
    <section className="library-card shrink-0 p-3" aria-label="Players and accuracy">
      <StatusLine ctl={ctl} />
      <div className="my-3 grid grid-cols-[minmax(0,1fr)_76px_minmax(0,1fr)] items-center gap-y-3.5">
        <Player ctl={ctl} color={left} />
        <div className="text-center">
          <p className="text-2xl leading-tight font-extrabold whitespace-nowrap">{score}</p>
          <p className="text-sm text-(--muted)">{verdict}</p>
        </div>
        <Player ctl={ctl} color={right} mirrored />
        {ring('left')}
        <span />
        {ring('right')}
      </div>
      <Graph ctl={ctl} height={60} />
    </section>
  );
}

/** One line of fixed height: the progress while the analysis runs, then the opening. */
function StatusLine({ ctl }: { ctl: ReviewController }) {
  const { done } = ctl.analysis;
  const percent = Math.round(ctl.analysis.percent);
  if (done) {
    const text = [ctl.review.opening?.name, formatTimeControl(ctl.record.timeControl)]
      .filter(Boolean)
      .join(' · ');
    return (
      <p className="h-6 truncate px-1 text-center text-[15px] text-(--muted)" title={text}>
        {text}
      </p>
    );
  }
  return (
    <div className="flex h-6 items-center gap-3 px-1 text-[15px] font-semibold">
      Analysing
      <div
        role="progressbar"
        aria-label="Analysis"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-3 flex-1 overflow-hidden rounded-full bg-(--accent-track)"
      >
        <div
          className="h-full rounded-full bg-(--accent) transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="w-10 text-right font-extrabold tabular-nums">{percent}%</span>
    </div>
  );
}

function Player({
  ctl,
  color,
  mirrored = false,
}: {
  ctl: ReviewController;
  color: Color;
  mirrored?: boolean;
}) {
  const { record } = ctl;
  const { name, rating } = record[color];
  const profile = useProfile(name, record.source === 'chesscom');
  return (
    <div
      className={`flex flex-col items-center gap-x-2.5 gap-y-1 text-center ${
        mirrored ? 'lg:flex-row-reverse lg:text-right' : 'lg:flex-row lg:text-left'
      }`}
    >
      <Avatar name={name} url={profile?.avatar ?? null} />
      <div className="max-w-full min-w-0 lg:flex-1">
        <p className="truncate text-[15px] leading-snug font-bold" title={name}>
          {name}
        </p>
        <p className="text-[15px] leading-snug text-(--muted)">{rating ?? 'Unrated'}</p>
      </div>
    </div>
  );
}

function Counts({ ctl }: { ctl: ReviewController }) {
  const { review, left, right, record } = ctl;
  const [open, setOpen] = useState(false);
  const { main } = summaryClasses(review.stats);
  const shown = CLASSIFICATIONS.filter((c) => open || main.includes(c));
  return (
    <section className="library-card flex shrink-0 grow flex-col px-3 pt-1" aria-label="Moves">
      <div role="table" aria-label="Moves by class" className="flex grow flex-col">
        <div role="row" className="sr-only">
          <span role="columnheader">{record[left].name}</span>
          <span role="columnheader">Class</span>
          <span role="columnheader">{record[right].name}</span>
        </div>
        {shown.map((type) => {
          const count = (side: Side, padding: string) => (
            <span
              role="cell"
              className={`library-number text-2xl font-extrabold tabular-nums ${padding}`}
              data-provisional={!ctl.analysis.done}
              style={{ color: classColor(type) }}
            >
              {review.stats[ctl[side]].counts[type]}
            </span>
          );
          return (
            <div
              key={type}
              role="row"
              className="grid max-h-14 min-h-11 grow grid-cols-[1fr_136px_1fr] items-center border-b border-(--line) text-center last:border-0 lg:min-h-10"
            >
              {/* The padding lines the numbers up with the rings above. */}
              {count('left', 'pl-[30px]')}
              <span role="rowheader" className="flex items-center gap-3 text-[17px] font-semibold">
                <ClassIcon type={type} size={30} />
                {CLASS_LABEL[type]}
              </span>
              {count('right', 'pr-[30px]')}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold text-(--muted) hover:text-(--text)"
      >
        {open ? 'Show less' : 'Show more'}
        <ChevronDown turned={open} />
      </button>
    </section>
  );
}

function Ratings({ ctl }: { ctl: ReviewController }) {
  const { elo } = ctl;
  return (
    <section aria-label="Game rating">
      <div className="grid grid-cols-2 gap-(--card-gap)">
        {SIDES.map((side) => (
          <Rating key={side} side={side} provisional={!ctl.analysis.done}>
            {elo ? `≈ ${elo[ctl[side]]}` : '–'}
          </Rating>
        ))}
      </div>
      {ctl.analysis.done && elo?.confidence === 'low' && (
        <p className="mt-2 text-center text-[15px] text-(--muted)">
          This game is too short for a reliable rating estimate.
        </p>
      )}
    </section>
  );
}

const Rating = ({
  side,
  provisional,
  children,
}: {
  side: Side;
  provisional: boolean;
  children: ReactNode;
}) => (
  <div
    className="library-card py-2.5 text-center"
    style={{ background: SIDE[side].soft, color: SIDE[side].ink }}
  >
    <p className="text-[15px] leading-tight font-semibold">Game rating</p>
    <p
      className="library-number text-4xl leading-tight font-extrabold tabular-nums"
      data-provisional={provisional}
    >
      {children}
    </p>
  </div>
);
