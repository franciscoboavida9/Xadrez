import type { ReactNode } from 'react';

const PATHS = {
  first: <path d="M6 5v14M18 5l-8 7 8 7z" />,
  previous: <path d="m15 5-8 7 8 7" />,
  next: <path d="m9 5 8 7-8 7" />,
  last: <path d="M18 5v14M6 5l8 7-8 7z" />,
  play: <path d="M8 5v14l11-7z" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="4" />,
  flip: <path d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4" />,
  back: <path d="M20 12H5M11 6l-6 6 6 6" />,
  bulb: <path d="M9 17c0-3-3-4-3-8a6 6 0 0 1 12 0c0 4-3 5-3 8zM10 21h4" />,
  star: <path d="m12 4 2.4 5.1 5.6.7-4.1 3.8 1.1 5.5L12 16.4 7 19.1l1.1-5.5L4 9.8l5.6-.7z" />,
  engine: <path d="M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />,
  chevron: <path d="m5 9 7 7 7-7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.5l3.5 2" />
    </>
  ),
  sync: (
    <path d="M20 11a8 8 0 0 0-14.5-3.500L4 9M4 4v5h5M4 13a8 8 0 0 0 14.500 3.500L20 15M20 20v-5h-5" />
  ),
  filter: <path d="M4 5h16l-6 7.500V19l-4-2v-4.500z" />,
  games: <path d="M4 6h16M4 12h16M4 18h16" />,
  progress: <path d="M4 4v16h16M8 15l4-5 3 3 5-7" />,
  retry: <path d="M4 12a8 8 0 1 0 2.600-5.900L4 8.500M4 3.500v5h5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  line: <path d="M5 19 18 6M9 6h9v9" />,
  settings: <path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className={`cl-icon cl-icon-${name}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
