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
  chevron: <path d="m5 9 7 7 7-7" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.5l3.5 2" />
    </>
  ),
  tick: <path d="m5 12.5 5 5L19.5 7" />,
  cross: <path d="m6 6 12 12M18 6 6 18" />,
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
