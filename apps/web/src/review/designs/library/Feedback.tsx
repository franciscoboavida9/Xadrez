import { useState, type ReactNode } from 'react';
import { formatScore, type ParsedMove } from '@chess-review/core';
import { ClassIcon } from '../../classes';
import { headline, type Retry, type ReviewController } from '../../useReview';
import { RetryIcon } from './icons';

/** Half-moves of the best line worth showing. */
const LINE_LENGTH = 8;

interface RetryText {
  glyph: Glyph;
  title: (san: string | null, played: string) => string;
  hint: string;
}
const RETRY: Record<Retry['status'], RetryText> = {
  waiting: {
    glyph: 'question',
    title: (_, played) => `Find a better move than ${played}`,
    hint: 'Drag a piece, or click it and then its square',
  },
  checking: { glyph: 'dots', title: (san) => `Checking ${san}…`, hint: 'One moment' },
  wrong: { glyph: 'cross', title: (san) => `${san} is not it`, hint: 'Try another move' },
  right: { glyph: 'check', title: (san) => `${san} is right`, hint: 'Well found' },
};

/** The card about the current move. Its buttons stay in place whatever the text below says. */
export function Feedback({ ctl }: { ctl: ReviewController }) {
  const { current, retry, score } = ctl;
  const [explained, setExplained] = useState(false);
  const review = current?.review ?? null;
  const open = explained && review !== null && retry === null;

  const tried = retry && RETRY[retry.status];
  const played = current ? moveName(current.move) : null;
  return (
    <section aria-label="Current move" className="library-card p-4">
      <div className="flex min-h-17 items-center gap-3 lg:min-h-13">
        {review && !tried ? (
          <ClassIcon type={review.classification} size={46} />
        ) : (
          <StateIcon glyph={tried?.glyph ?? (current ? 'dots' : 'start')} />
        )}
        <div role="status" className="min-w-0 flex-1">
          <p className="text-[19px] leading-tight font-bold">
            {tried ? tried.title(retry.san, current?.move.san ?? '') : headline(ctl)}
          </p>
          <p className="text-[15px] leading-snug text-(--muted)">
            {tried ? tried.hint : (played ?? 'Press Next to begin')}
          </p>
        </div>
        {!retry && (review || !current) && (
          <span className="rounded-xl bg-(--surface-2) px-3 py-1.5 text-lg font-extrabold tabular-nums">
            <span className="sr-only">Evaluation </span>
            {formatScore(score)}
          </span>
        )}
      </div>

      <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
        {retry ? (
          <button
            type="button"
            className="library-button"
            onClick={() => {
              ctl.stopRetry();
              setExplained(true);
            }}
          >
            {retry.status === 'right' ? 'Explain' : 'Show answer'}
          </button>
        ) : (
          <button
            type="button"
            className="library-button"
            aria-expanded={open}
            disabled={!review}
            onClick={() => setExplained(!open)}
          >
            Explain
          </button>
        )}
        {ctl.canRetry && !retry && (
          <button type="button" className="library-button" onClick={ctl.startRetry}>
            <RetryIcon />
            Retry
          </button>
        )}
        <button
          type="button"
          className="library-button primary"
          disabled={ctl.ply === ctl.last}
          onClick={ctl.next}
        >
          Next
        </button>
      </div>

      {open && current && (
        <div className="mt-3 rounded-2xl bg-(--surface-2) px-4 py-3" data-testid="explanation">
          <p>{review.explanation}</p>
          {review.bestLine.length > 0 && (
            <p className="mt-1.5 text-[15px] leading-normal">
              <span className="text-(--muted)">Best line </span>
              <span className="font-semibold">{lineText(current.move, review.bestLine)}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

const moveName = ({ moveNumber, color, san }: ParsedMove) =>
  `${moveNumber}${color === 'white' ? '.' : '…'} ${san}`;

/** Adds move numbers: "12… Kh8 13. Qd2 Rf8". */
function lineText(start: ParsedMove, line: string[]): string {
  const offset = start.color === 'white' ? 0 : 1;
  return line
    .slice(0, LINE_LENGTH)
    .map((san, i) => {
      const half = i + offset;
      const number = start.moveNumber + Math.floor(half / 2);
      if (half % 2 === 0) return `${number}. ${san}`;
      return i === 0 ? `${number}… ${san}` : san;
    })
    .join(' ');
}

type Glyph = 'start' | 'question' | 'dots' | 'cross' | 'check';

const GLYPH: Record<Glyph, ReactNode> = {
  start: <path d="M8 5.500v13l10.500-6.500z" fill="currentColor" />,
  question: (
    <path d="M8.500 9a3.500 3.500 0 1 1 5 3.200c-1 .5-1.500 1.200-1.500 2.300M12 18.500v.01" />
  ),
  dots: <path d="M6 12h.01M12 12h.01M18 12h.01" />,
  cross: <path d="m7 7 10 10M17 7 7 17" />,
  check: <path d="m5.500 12.500 4.500 4.500 8.500-10" />,
};

/** Fills the place of the class icon when there is no class to show. */
const StateIcon = ({ glyph }: { glyph: Glyph }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`size-[46px] shrink-0 rounded-2xl p-2 ${
      glyph === 'cross'
        ? 'bg-(--c-blunder) text-white'
        : glyph === 'check'
          ? 'bg-(--c-best) text-white'
          : 'bg-(--accent-soft) text-(--accent)'
    }`}
  >
    {GLYPH[glyph]}
  </svg>
);
