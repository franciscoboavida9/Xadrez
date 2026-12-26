import type { GameReview, PositionEval } from '@chess-review/core';
import { updateSettings, useSettings } from '../settings';
import { useStacked } from '../stacked';
import { ClassIcon } from './classes';
import { EngineLines } from './EngineLines';
import { EvalGraph } from './EvalGraph';
import { Actions, Feedback } from './Feedback';
import { Icon, type IconName } from './icons';
import { MoveList } from './MoveList';
import { BackToGames, PanelHead } from './PanelHead';
import type { RetryView } from './retry';
import { Tabs } from './Tabs';
import { headline, type OnBoard, type ReviewController } from './useReview';

export type Panel = 'review' | 'analysis';

/**
 * Step 3: one move at a time, explained or with the engine's lines. Only the move list scrolls. On
 * phones app.css puts the board between the verdict and the moves.
 */
export function Review({
  ctl,
  on,
  retry,
  line,
  evaluation,
  panel,
  onPanel,
}: {
  ctl: ReviewController;
  on: OnBoard;
  retry: RetryView | null;
  /** Review of the open line. */
  line: GameReview | null;
  /** Best lines for the position on the board. */
  evaluation: PositionEval | null;
  panel: Panel;
  onPanel: (panel: Panel) => void;
}) {
  const stacked = useStacked();
  const analysing = panel === 'analysis';
  const actions = <Actions ctl={ctl} on={on} retry={retry} />;
  const moves = <MoveList ctl={ctl} open={line} />;
  return (
    <section className="cl-panel cl-review" aria-label="Move by move review">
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
        <div className="cl-card">
          <Feedback ctl={ctl} on={on} retry={retry} opening={(line ?? ctl.review).opening?.name} />
          {!stacked && actions}
        </div>
      )}
      {stacked ? (
        <>
          <nav className="cl-strip" aria-label="Moves">
            {moveButton('Previous move', 'previous', ctl.previous, !ctl.canPrevious)}
            {moves}
            {moveButton('Next move', 'next', ctl.next, !ctl.canNext)}
          </nav>
          {actions}
        </>
      ) : (
        <>
          {moves}
          {!analysing && (
            <div className="cl-graph">
              <EvalGraph ctl={ctl} height={76} />
            </div>
          )}
          <Controls ctl={ctl} resume={analysing} />
        </>
      )}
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
  const back = ctl.showSummary ? (
    <button
      type="button"
      className="cl-tool"
      aria-label="Back to the summary"
      title="Back to the summary"
      onClick={ctl.showSummary}
    >
      <Icon name="back" />
    </button>
  ) : (
    <BackToGames />
  );
  const { bestLine } = useSettings();
  const boardTools = (
    <>
      <button
        type="button"
        className="cl-tool"
        aria-label="Best move line"
        title="Best move line"
        aria-pressed={bestLine}
        onClick={() => updateSettings({ bestLine: !bestLine })}
      >
        <Icon name="line" />
      </button>
      <button
        type="button"
        className="cl-tool"
        aria-label="Flip board"
        title="Flip board (F)"
        onClick={ctl.flip}
      >
        <Icon name="flip" />
      </button>
    </>
  );
  if (useStacked()) {
    const analysing = panel === 'analysis';
    return (
      <PanelHead
        title={busy ?? (analysing ? 'Analysis' : 'Review')}
        left={back}
        right={
          <>
            <button
              type="button"
              className="cl-tool"
              aria-label="Analysis"
              aria-pressed={analysing}
              onClick={() => onPanel(analysing ? 'review' : 'analysis')}
            >
              <Icon name="engine" />
            </button>
            {boardTools}
          </>
        }
      />
    );
  }
  return (
    <header className="cl-head">
      {back}
      <Tabs
        tabs={PANELS}
        selected={panel}
        onSelect={onPanel}
        busy={busy ? { review: busy } : undefined}
      />
      <span>{boardTools}</span>
    </header>
  );
}

const moveButton = (label: string, icon: IconName, onClick: () => void, disabled = false) => (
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

function Controls({ ctl, resume }: { ctl: ReviewController; resume: boolean }) {
  const { canPrevious, canNext, playing } = ctl;
  return (
    <nav className="cl-controls" aria-label="Moves">
      {moveButton('First move', 'first', ctl.first, !canPrevious)}
      {moveButton('Previous move', 'previous', ctl.previous, !canPrevious)}
      {resume && ctl.side ? (
        <button type="button" className="cl-btn cl-btn-primary" onClick={ctl.back}>
          Resume
        </button>
      ) : (
        moveButton(playing ? 'Pause' : 'Play', playing ? 'pause' : 'play', ctl.togglePlay)
      )}
      {moveButton('Next move', 'next', ctl.next, !canNext)}
      {moveButton('Last move', 'last', ctl.end, !canNext)}
    </nav>
  );
}
