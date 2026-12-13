import { useEffect, useRef, type ReactNode } from 'react';
import { MoveList } from '../../MoveList';
import type { ReviewController } from '../../useReview';
import { Feedback } from './Feedback';
import { Graph } from './Graph';
import {
  FirstIcon,
  FlipIcon,
  KeyMomentIcon,
  LastIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
} from './icons';

/** Keeps the current move in view when the list gets shorter, as when the explanation opens. */
function useCenteredMove() {
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = card.current?.querySelector<HTMLElement>('.moves');
    if (!list) return;
    const observer = new ResizeObserver(() => {
      const active = list.querySelector('[aria-current="true"]');
      if (!active) return;
      const [box, move] = [list.getBoundingClientRect(), active.getBoundingClientRect()];
      list.scrollTop += move.top - box.top - (box.height - move.height) / 2;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  return card;
}

/** Screen 2: the current move, the move list, the graph and the navigation. */
export function Review({ ctl }: { ctl: ReviewController }) {
  const { nextKeyPly } = ctl;
  const moves = useCenteredMove();
  return (
    <div className="library-panel">
      <h1 className="sr-only">Game review</h1>
      <Feedback ctl={ctl} />
      <section ref={moves} aria-label="Moves" className="library-card flex min-h-0 flex-1 flex-col">
        <div className="flex gap-2 border-b border-(--line) p-3">
          <button type="button" className="library-button small" onClick={ctl.showSummary}>
            Summary
          </button>
          <button
            type="button"
            className="library-button small"
            aria-label="Flip board"
            onClick={ctl.flip}
          >
            <FlipIcon />
            Flip
          </button>
          <button
            type="button"
            className="library-button small ml-auto"
            disabled={nextKeyPly === null}
            title="Jump to the next key moment"
            onClick={() => nextKeyPly !== null && ctl.jump(nextKeyPly)}
          >
            <KeyMomentIcon />
            Key moment
          </button>
        </div>
        <MoveList ctl={ctl} iconSize={22} />
      </section>
      <section aria-label="Evaluation graph" className="library-card p-3">
        <Graph ctl={ctl} height={72} />
      </section>
      <Navigation ctl={ctl} />
    </div>
  );
}

function Navigation({ ctl }: { ctl: ReviewController }) {
  const atStart = ctl.ply === 0;
  const atEnd = ctl.ply === ctl.last;
  return (
    <div role="group" aria-label="Navigation" className="library-dock grid grid-cols-5 gap-2">
      <NavButton label="First move" disabled={atStart} onClick={ctl.first}>
        <FirstIcon />
      </NavButton>
      <NavButton label="Previous move" disabled={atStart} onClick={ctl.previous}>
        <PreviousIcon />
      </NavButton>
      <NavButton label={ctl.playing ? 'Pause' : 'Play'} onClick={ctl.togglePlay}>
        {ctl.playing ? <PauseIcon /> : <PlayIcon />}
      </NavButton>
      <NavButton label="Next move" disabled={atEnd} onClick={ctl.next}>
        <NextIcon />
      </NavButton>
      <NavButton label="Last move" disabled={atEnd} onClick={ctl.end}>
        <LastIcon />
      </NavButton>
    </div>
  );
}

function NavButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="library-button raised"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
