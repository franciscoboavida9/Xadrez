const RADIUS = 66;
const STROKE = 14;
/** Share of the ring that the two rounded ends add, so the visible arc matches the number. */
const CAPS = (STROKE / (2 * Math.PI * RADIUS)) * 100;

/** A large progress ring with the accuracy inside. Paler while the number can still change. */
export function AccuracyRing({
  value,
  provisional,
  ink,
  track,
}: {
  /** Null before the first move is analysed. */
  value: number | null;
  provisional: boolean;
  ink: string;
  track: string;
}) {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[164px]">
      <svg viewBox="0 0 150 150" className="block" aria-hidden="true">
        <g fill="none" strokeWidth={STROKE}>
          <circle cx="75" cy="75" r={RADIUS} style={{ stroke: track }} />
          {value !== null && (
            <circle
              className="library-ring library-number"
              data-provisional={provisional}
              cx="75"
              cy="75"
              r={RADIUS}
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - Math.max(0, value - CAPS)}
              transform={`rotate(${(CAPS / 2) * 3.6 - 90} 75 75)`}
              strokeLinecap="round"
              style={{ stroke: ink }}
            />
          )}
        </g>
      </svg>
      <p className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="library-number text-[34px] lg:text-[40px] leading-none font-extrabold tracking-tight"
          data-provisional={provisional}
        >
          {value === null ? '–' : value.toFixed(1)}
          {value !== null && <span className="text-base lg:text-xl">%</span>}
        </span>
        <span className="mt-1 text-[15px] leading-none font-semibold text-(--muted)">
          {provisional ? 'so far' : 'Accuracy'}
        </span>
      </p>
    </div>
  );
}
