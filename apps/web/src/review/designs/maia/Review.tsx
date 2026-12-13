import { useState, type CSSProperties } from 'react';
import { formatScore, type ParsedMove } from '@chess-review/core';
import { ClassIcon, classColor } from '../../classes';
import { EvalGraph } from '../../EvalGraph';
import { MoveList } from '../../MoveList';
import { headline, type Retry, type ReviewController } from '../../useReview';
import { Icon } from './icons';

export function Review({ ctl }: { ctl: ReviewController }) {
  const { nextKeyPly } = ctl;
  return (
    <section className="maia-panel" aria-label="Move review">
      {ctl.retry ? <RetryCard ctl={ctl} retry={ctl.retry} /> : <FeedbackCard ctl={ctl} />}
      <div className="maia-glass maia-moves flex flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between gap-1 border-b border-white/10 p-1">
          <button type="button" className="maia-tool" onClick={ctl.showSummary}>
            <Icon name="back" size={18} />
            Summary
          </button>
          <button type="button" className="maia-tool" onClick={ctl.flip}>
            <Icon name="flip" size={18} />
            <span>
              Flip<span className="max-sm:sr-only"> board</span>
            </span>
          </button>
          <button
            type="button"
            className="maia-tool"
            disabled={nextKeyPly === null}
            onClick={() => nextKeyPly !== null && ctl.jump(nextKeyPly)}
          >
            <Icon name="key" size={18} />
            Next key move
          </button>
        </div>
        <MoveList ctl={ctl} iconSize={22} />
      </div>
      <div className="maia-glass p-2">
        <EvalGraph ctl={ctl} height={84} />
      </div>
      <Navigation ctl={ctl} />
    </section>
  );
}

const tone = (color: string) => ({ '--tone': color }) as CSSProperties;

function FeedbackCard({ ctl }: { ctl: ReviewController }) {
  const { current, ply, last, score } = ctl;
  const [explained, setExplained] = useState<number | null>(null);
  const review = current?.review ?? null;
  const pending = current !== null && review === null;
  const open = review !== null && explained === ply;
  const whiteAhead = score.kind === 'mate' ? score.winner === 'white' : score.cp >= 0;
  const mated = score.kind === 'mate' && score.moves === 0;
  return (
    <div
      className="maia-glass maia-feedback p-4"
      data-testid="feedback"
      style={tone(review ? classColor(review.classification) : 'var(--accent)')}
    >
      <div className="flex min-h-12 items-center gap-3.5">
        {review ? (
          <ClassIcon type={review.classification} size={46} />
        ) : (
          <Icon name={pending ? 'wait' : 'board'} size={46} />
        )}
        <p aria-live="polite" className="min-w-0 flex-1 text-[21px] leading-tight font-bold">
          {pending ? 'Analysing this move…' : headline(ctl)}
        </p>
        {/* Until the analysis gets here, ctl.score is the one of an earlier move. */}
        {ctl.review.evals[ply] && (
          <span
            className="rounded-xl px-3 py-1.5 text-[19px] font-bold tabular-nums"
            style={
              whiteAhead
                ? { background: 'var(--ivory)', color: 'var(--ivory-ink)' }
                : { background: 'var(--ebony)', color: 'var(--ivory)' }
            }
          >
            {mated ? 'Mate' : formatScore(score)}
          </span>
        )}
      </div>
      {open && current && (
        <div id="maia-explanation" className="mt-3 text-[16px] leading-relaxed">
          <p>{review.explanation}</p>
          {review.bestLine.length > 0 && (
            <p className="mt-2 rounded-xl bg-black/30 px-3 py-2">
              <span className="mr-2 text-(--muted)">Best line</span>
              {numberedLine(current.move, review.bestLine)}
            </p>
          )}
        </div>
      )}
      <div className="mt-3.5 grid auto-cols-fr grid-flow-col gap-2.5">
        <button
          type="button"
          className="maia-btn"
          disabled={!review}
          aria-expanded={open}
          aria-controls={open ? 'maia-explanation' : undefined}
          onClick={() => setExplained(open ? null : ply)}
        >
          Explain
          <Icon name={open ? 'up' : 'down'} size={18} />
        </button>
        {ctl.canRetry && (
          <button type="button" className="maia-btn" onClick={ctl.startRetry}>
            <Icon name="retry" size={18} />
            Retry
          </button>
        )}
        <button
          type="button"
          className="maia-btn maia-btn-primary"
          disabled={ply === last}
          onClick={ctl.next}
        >
          Next
          <Icon name="next" size={18} />
        </button>
      </div>
    </div>
  );
}

const RETRY_TEXT: Record<Retry['status'], { color: string; hint: string }> = {
  waiting: { color: 'var(--accent)', hint: 'Drag a piece, or click it and then its square.' },
  checking: { color: 'var(--accent)', hint: 'The engine is looking at your move.' },
  wrong: { color: 'var(--c-blunder)', hint: 'The position is back. Have another go.' },
  right: { color: 'var(--c-best)', hint: 'That is as good as the engine’s choice, or very close.' },
};

function RetryCard({ ctl, retry }: { ctl: ReviewController; retry: Retry }) {
  const { color, hint } = RETRY_TEXT[retry.status];
  const solved = retry.status === 'right';
  const title = {
    waiting: 'Find a better move',
    checking: `Checking ${retry.san}…`,
    wrong: `${retry.san} is not the one`,
    right: `${retry.san} is right`,
  }[retry.status];
  return (
    <div className="maia-glass maia-feedback p-4" data-testid="retry" style={tone(color)}>
      <div className="flex min-h-12 items-center gap-3.5" aria-live="polite">
        <span
          className="grid size-[46px] shrink-0 place-items-center rounded-[14px] text-(--accent-ink)"
          style={{ background: color }}
        >
          <Icon name="retry" size={26} />
        </span>
        <div className="leading-tight">
          <p className="text-[21px] font-bold">{title}</p>
          <p className="mt-1 text-[16px]">{hint}</p>
        </div>
      </div>
      <div className="mt-3.5 grid auto-cols-fr grid-flow-col gap-2.5">
        <button type="button" className="maia-btn" onClick={ctl.stopRetry}>
          {solved ? 'Back to the move' : 'Stop trying'}
        </button>
        {solved && (
          <button
            type="button"
            className="maia-btn maia-btn-primary"
            disabled={ctl.ply === ctl.last}
            onClick={ctl.next}
          >
            Next
            <Icon name="next" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

/** "12… Kh8 13. Qxg5 Rg8": the engine line with move numbers, starting at the given move. */
function numberedLine(from: ParsedMove, line: string[]): string {
  const offset = from.color === 'white' ? 0 : 1;
  return line
    .map((san, i) => {
      const number = from.moveNumber + Math.floor((i + offset) / 2);
      if ((i + offset) % 2 === 0) return `${number}. ${san}`;
      return i === 0 ? `${number}… ${san}` : san;
    })
    .join(' ');
}

function Navigation({ ctl }: { ctl: ReviewController }) {
  const { ply, last, playing } = ctl;
  return (
    <nav aria-label="Moves" className="maia-dock grid grid-cols-5 gap-2">
      <NavButton label="First move" icon="first" disabled={ply === 0} onClick={ctl.first} />
      <NavButton
        label="Previous move"
        icon="previous"
        disabled={ply === 0}
        onClick={ctl.previous}
      />
      <NavButton
        label={playing ? 'Pause' : 'Play'}
        icon={playing ? 'pause' : 'play'}
        onClick={ctl.togglePlay}
      />
      <NavButton label="Next move" icon="next" disabled={ply === last} onClick={ctl.next} />
      <NavButton label="Last move" icon="last" disabled={ply === last} onClick={ctl.end} />
    </nav>
  );
}

function NavButton({
  label,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  icon: 'first' | 'previous' | 'play' | 'pause' | 'next' | 'last';
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="maia-btn"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={26} />
    </button>
  );
}
