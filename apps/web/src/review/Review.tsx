import { EvalGraph } from './EvalGraph';
import { Feedback } from './Feedback';
import { Icon, type IconName } from './icons';
import { MoveList } from './MoveList';
import { PanelHead } from './PanelHead';
import type { ReviewController } from './useReview';

/** Step 3: one move at a time. Only the move list scrolls. */
export function Review({ ctl }: { ctl: ReviewController }) {
  const { done, whole, percent } = ctl.analysis;
  return (
    <section className="cl-panel" aria-label="Move by move review">
      <PanelHead
        // Labels can still change until the analysis is done, so this says that it is not.
        title={
          done ? 'Game Review' : `${whole ? 'Refining' : 'Analysing'} · ${Math.round(percent)}%`
        }
        left={
          <button
            type="button"
            className="cl-tool"
            aria-label="Back to the summary"
            title="Back to the summary"
            onClick={ctl.showSummary}
          >
            <Icon name="back" />
          </button>
        }
        right={
          <button
            type="button"
            className="cl-tool"
            aria-label="Flip board"
            title="Flip board (F)"
            onClick={ctl.flip}
          >
            <Icon name="flip" />
          </button>
        }
      />
      <Feedback ctl={ctl} />
      <MoveList ctl={ctl} iconSize={22} />
      <div className="cl-graph">
        <EvalGraph ctl={ctl} height={76} />
      </div>
      <Controls ctl={ctl} />
    </section>
  );
}

function Controls({ ctl }: { ctl: ReviewController }) {
  const { ply, last, playing } = ctl;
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
      {button('First move', 'first', ctl.first, ply === 0)}
      {button('Previous move', 'previous', ctl.previous, ply === 0)}
      {button(playing ? 'Pause' : 'Play', playing ? 'pause' : 'play', ctl.togglePlay)}
      {button('Next move', 'next', ctl.next, ply === last)}
      {button('Last move', 'last', ctl.end, ply === last)}
    </nav>
  );
}
