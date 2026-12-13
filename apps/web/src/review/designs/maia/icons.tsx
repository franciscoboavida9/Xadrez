import type { ReactNode } from 'react';

const PATHS = {
  first: <path d="M6 5v14M19 5l-9 7 9 7z" />,
  previous: <path d="m15 5-8 7 8 7" />,
  play: <path d="M8 5v14l11-7z" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="4" />,
  next: <path d="m9 5 8 7-8 7" />,
  last: <path d="M18 5v14M5 5l9 7-9 7z" />,
  down: <path d="m5 9 7 7 7-7" />,
  up: <path d="m5 15 7-7 7 7" />,
  back: <path d="M20 12H5M11 5l-7 7 7 7" />,
  flip: <path d="M7 20V5M3 9l4-4 4 4M17 4v15M13 15l4 4 4-4" />,
  key: <path d="M12 3l2.600 6.400L21 12l-6.400 2.600L12 21l-2.600-6.400L3 12l6.400-2.600z" />,
  retry: <path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500M4 4v4.500h4.500" />,
  wait: (
    <path d="M7 3.500h10M7 20.500h10M8 3.500c0 5 8 5 8 8.500s-8 3.500-8 8.500M16 3.500c0 5-8 5-8 8.500s8 3.500 8 8.500" />
  ),
  board: <path d="M4 4h16v16H4zM12 4v16M4 12h16" />,
} satisfies Record<string, ReactNode>;

const FILLED = new Set<keyof typeof PATHS>(['first', 'play', 'last', 'key']);

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0"
      fill={FILLED.has(name) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
