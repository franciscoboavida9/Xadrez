import type { GameReview, PositionEval } from '@chess-review/core';
import { ClassIcon } from './classes';
import { EngineLines } from './EngineLines';
import { EvalGraph } from './EvalGraph';
import { Feedback } from './Feedback';
import { Icon, type IconName } from './icons';
import { MoveList } from './MoveList';
import { headline, type OnBoard, type ReviewController } from './useReview';

export type Panel = 'review' | 'analysis';

/** Step 3: one move at a time, explained or with the engine's lines. Only the move list scrolls. */
export function Review({
  ctl,
  on,
  line,
  evaluation,
  panel,
  onPanel,
}: {
  ctl: ReviewController;
  on: OnBoard;
  /** Review of the open line. */
  line: GameReview | null;
  /** Best lines for the position on the board. */
  evaluation: PositionEval | null;
  panel: Panel;
  onPanel: (panel: Panel) => void;
}) {
  const analysing = panel === 'analysis';
  return (
    <section className="cl-panel" aria-label="Move by move review">
      <Head ctl={ctl} panel={panel} onPanel={onPanel} />
      {analysing ? (
        <>
          <div className="cl-slim" aria-live={ctl.playing ? 'off' : 'polite'}>
            {on.review && <ClassIcon type={on.review.classification} size={26} />}
            <p className="cl-headline">{headline(on)}</p>
          </div>
          <EngineLines ctl={ctl} evaluation={evaluation} />
        </>
      ) : (
        <Feedback ctl={ctl} on={on} />
      )}
      <MoveList ctl={ctl} open={line} />
      {!analysing && (
        <div className="cl-graph">
          <EvalGraph ctl={ctl} height={76} />
        </div>
      )}
      <Controls ctl={ctl} resume={analysing} />
    </section>
  );
}

const PANELS = [
  { name: 'review', label: 'Review', icon: 'star' },
  { name: 'analysis', label: 'Analysis', icon: 'engine' },
] as const;

function Head({
  ctl,
  panel,
  onPanel,
}: {
  ctl: ReviewController;
  panel: Panel;
  onPanel: (panel: Panel) => void;
}) {
  const { done, whole, percent } = ctl.analysis;
  // Labels can still change until the analysis is done, so this says that it is not.
  const busy = done ? null : `${whole ? 'Refining' : 'Analysing'} · ${Math.round(percent)}%`;
  return (
    <header className="cl-head">
      <button
        type="button"
        className="cl-tool"
        aria-label="Back to the summary"
        title="Back to the summary"
        onClick={ctl.showSummary}
      >
        <Icon name="back" />
      </button>
      <div className="cl-tabs" role="tablist">
        {PANELS.map(({ name, label, icon }) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={panel === name}
            aria-label={label}
            onClick={() => onPanel(name)}
          >
            {busy && name === 'review' ? (
              busy
            ) : (
              <>
                <Icon name={icon} size={20} />
                {label}
              </>
            )}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="cl-tool"
        aria-label="Flip board"
        title="Flip board (F)"
        onClick={ctl.flip}
      >
        <Icon name="flip" />
      </button>
    </header>
  );
}

function Controls({ ctl, resume }: { ctl: ReviewController; resume: boolean }) {
  const { canPrevious, canNext, playing } = ctl;
  const button = (label: string, icon: IconName, onClick: () => void, disabled = false) => (
    <button
      type="button"
      className="cl-btn"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={28} />
    </button>
  );
  return (
    <nav className="cl-controls" aria-label="Moves">
      {button('First move', 'first', ctl.first, !canPrevious)}
      {button('Previous move', 'previous', ctl.previous, !canPrevious)}
      {resume && ctl.side ? (
        <button type="button" className="cl-btn cl-btn-primary" onClick={ctl.back}>
          Resume
        </button>
      ) : (
        button(playing ? 'Pause' : 'Play', playing ? 'pause' : 'play', ctl.togglePlay)
      )}
      {button('Next move', 'next', ctl.next, !canNext)}
      {button('Last move', 'last', ctl.end, !canNext)}
    </nav>
  );
}
