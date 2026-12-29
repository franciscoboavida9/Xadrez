import type { Classification, GameReview } from '@chess-review/core';
import type { ReactNode } from 'react';

export const CLASS_LABEL: Record<Classification, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  forced: 'Forced',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

/** Only moves worth noticing get a colour and an icon; the rest stay plain. */
export const MARKED = new Set<Classification>([
  'brilliant',
  'great',
  'best',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

/** CSS colour of a class. The values live in index.css. */
export const classColor = (c: Classification) => `var(--c-${c})`;

const exclamation = (x: number) => (
  <path key={x} d={`M${x - 1.9} 4.8h3.8l-.7 8.4h-2.4zM${x - 1.7} 15h3.4v3.4h-3.4z`} />
);
const question = (x: number) => (
  <g key={x}>
    <path
      d={`M${x - 2.6} 8.6c0-3.6 5.4-3.6 5.4 0 0 2.2-2.7 2.3-2.7 4.8`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
    />
    <path d={`M${x - 1.6} 15h3.4v3.4h-3.4z`} />
  </g>
);

export const STAR = (
  <path d="m12 4.3 2.3 4.9 5.3.7-3.9 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3-3.9-3.7 5.3-.7z" />
);

/** The usual chess.com signs, drawn by us on a 24x24 grid. */
const SYMBOL: Record<Classification, ReactNode> = {
  brilliant: [exclamation(8.9), exclamation(15.1)],
  great: exclamation(12),
  best: STAR,
  excellent: (
    <path d="M5.5 11h2.7v7.2H5.5zM9.3 11l2.5-3.2.3-3c1.9-.3 2.9 1 2.7 2.7L14.4 9.7h3.3c1 0 1.6.8 1.4 1.7l-1.2 5.4c-.2.9-.9 1.4-1.7 1.4h-5.1l-1.8-.8z" />
  ),
  good: <path d="m5.2 12.4 2.2-2.2 2.9 2.9 6.3-6.4 2.2 2.2-8.5 8.7z" />,
  book: (
    <path d="M4.7 7c2.3-.9 4.7-.7 6.7.6v10.2c-2-1.2-4.4-1.4-6.7-.6zM19.3 7c-2.3-.9-4.7-.7-6.7.6v10.2c2-1.2 4.4-1.4 6.7-.6z" />
  ),
  forced: <path d="M5 10.1h6.6V6l7.6 6-7.6 6v-4.1H5z" />,
  inaccuracy: [question(8.7), exclamation(15.8)],
  mistake: question(12),
  miss: (
    <path d="m7.9 5.7 4.1 4.1 4.1-4.1 2.2 2.2-4.1 4.1 4.1 4.1-2.2 2.2-4.1-4.1-4.1 4.1-2.2-2.2L9.8 12 5.7 7.9z" />
  ),
  blunder: [question(8.2), question(15.6)],
};

export function ClassIcon({ type, size }: { type: Classification; size: number | string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={CLASS_LABEL[type]}
      style={{ display: 'block', flexShrink: 0, width: size, height: size, color: '#fff' }}
    >
      <circle cx="12" cy="12" r="12" style={{ fill: classColor(type) }} />
      {/* The same sign a little lower, as a soft edge. */}
      <g fill="#000" color="#000" opacity="0.2" transform="translate(0 .7)">
        {SYMBOL[type]}
      </g>
      <g fill="currentColor">{SYMBOL[type]}</g>
    </svg>
  );
}

/** Classes that count as key moments on the graph. */
export const KEY_CLASSES: readonly Classification[] = [
  'brilliant',
  'great',
  'mistake',
  'miss',
  'blunder',
];

/** The summary rows that are always shown; "show more" adds the rest. */
export function summaryClasses(stats: GameReview['stats']): Classification[] {
  const main: Classification[] = ['great', 'best', 'excellent', 'mistake', 'miss', 'blunder'];
  const hasBrilliant = stats.white.counts.brilliant + stats.black.counts.brilliant > 0;
  return hasBrilliant ? ['brilliant', ...main] : main;
}
