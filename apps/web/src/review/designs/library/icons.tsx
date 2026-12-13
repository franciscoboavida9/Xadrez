import type { ReactNode } from 'react';

function Icon({ size = 25, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

export const ChevronDown = ({ turned }: { turned: boolean }) => (
  <Icon>
    <path
      d="m5 9 7 7 7-7"
      className="origin-center transition-transform"
      style={{ transform: turned ? 'rotate(180deg)' : undefined }}
    />
  </Icon>
);
export const FirstIcon = () => (
  <Icon>
    <path d="M6 5v14M18 5l-7 7 7 7" />
  </Icon>
);
export const PreviousIcon = () => (
  <Icon>
    <path d="m15 5-7 7 7 7" />
  </Icon>
);
export const NextIcon = () => (
  <Icon>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);
export const LastIcon = () => (
  <Icon>
    <path d="M18 5v14M6 5l7 7-7 7" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon>
    <path d="M8 5.5v13l10.500-6.500z" fill="currentColor" />
  </Icon>
);
export const PauseIcon = () => (
  <Icon>
    <path d="M8.500 6v12M15.500 6v12" strokeWidth="4" />
  </Icon>
);
export const FlipIcon = () => (
  <Icon size={19}>
    <path d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4" />
  </Icon>
);
export const KeyMomentIcon = () => (
  <Icon size={19}>
    <path d="M12 3.500 20.500 12 12 20.500 3.500 12z" />
  </Icon>
);
export const RetryIcon = () => (
  <Icon size={19}>
    <path d="M5 12a7 7 0 1 0 2.500-5.400M5 4v4.500h4.500" />
  </Icon>
);
