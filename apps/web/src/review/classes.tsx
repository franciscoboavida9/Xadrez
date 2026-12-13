import type { Classification, GameReview } from '@chess-review/core';
import type { ReactNode } from 'react';

export const CLASS_LABEL: Record<Classification, string> = {
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  miss: 'Miss',
  blunder: 'Blunder',
};

/** CSS colour of a class. The values live in index.css, where a design may override them. */
export const classColor = (c: Classification) => `var(--c-${c})`;

/** Our own symbols, drawn on a 24x24 grid on a rounded tile. */
const SYMBOL: Record<Classification, ReactNode> = {
  // cut gem
  brilliant: <path d="M8 7h8l3 4-7 8-7-8zM5 11h14M10 11l2 8 2-8-2-4z" />,
  // rising double chevron
  great: <path d="m6.5 12 5.5-5 5.5 5M6.5 17.500l5.500-5 5.500 5" />,
  // bullseye
  best: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </>
  ),
  // double tick
  excellent: <path d="m4.500 12.500 3.500 3.500 7-8M12 15.500l.8.500 7-8" />,
  // single tick
  good: <path d="m6.500 12.500 4 4 7.500-9" />,
  // bookmark
  book: <path d="M8 6h8v12.500l-4-3.500-4 3.500z" />,
  // wave
  inaccuracy: <path d="M5 13.500c2.300-4.500 4.700-4.500 7-1.500s4.700 3 7-1.500" />,
  // falling line
  mistake: <path d="M6 7.500 11 12l2-2 5 6.500M18 12v4.500h-4.500" />,
  // dashed ring with a slash
  miss: (
    <>
      <circle cx="12" cy="12" r="6.5" strokeDasharray="4.2 2.6" />
      <path d="m9.500 14.500 5-5" />
    </>
  ),
  // bolt
  blunder: <path d="M13.500 5 7.500 13h4l-1 6 6-8h-4z" fill="currentColor" />,
};

export function ClassIcon({ type, size = 24 }: { type: Classification; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role="img"
      aria-label={CLASS_LABEL[type]}
      style={{ flexShrink: 0, color: 'var(--class-symbol, #fff)' }}
    >
      <rect x="1" y="1" width="22" height="22" rx="7" style={{ fill: classColor(type) }} />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {SYMBOL[type]}
      </g>
    </svg>
  );
}

/** Classes that count as key moments on the graph and for "next key moment". */
export const KEY_CLASSES: readonly Classification[] = [
  'brilliant',
  'great',
  'mistake',
  'miss',
  'blunder',
];

/** Summary rows: the ones always shown, and the ones behind "show more". */
export function summaryClasses(stats: GameReview['stats']): {
  main: Classification[];
  more: Classification[];
} {
  const hasBrilliant = stats.white.counts.brilliant + stats.black.counts.brilliant > 0;
  const main: Classification[] = ['great', 'best', 'excellent', 'mistake', 'miss', 'blunder'];
  const more: Classification[] = ['good', 'book', 'inaccuracy'];
  return hasBrilliant
    ? { main: ['brilliant', ...main], more }
    : { main, more: ['brilliant', ...more] };
}
