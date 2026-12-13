import { EvalGraph } from '../../EvalGraph';
import { MoveList } from '../../MoveList';
import type { ReviewController } from '../../useReview';
import { Feedback } from './Feedback';
import { Icon, type IconName } from './icons';

/** Screen 2: one move at a time. Only the move list scrolls. */
export function Review({ ctl }: { ctl: ReviewController }) {
  const { nextKeyPly } = ctl;
  return (
    <section className="cl-panel" aria-label="Move by move review">
      <Feedback ctl={ctl} />
      <div className="cl-tools">
        <button type="button" className="cl-tool" onClick={ctl.showSummary}>
          <Icon name="back" size={20} />
          Summary
        </button>
        <button
          type="button"
          className="cl-tool cl-tool-icon"
          aria-label="Flip board"
          title="Flip board (F)"
          onClick={ctl.flip}
        >
          <Icon name="flip" size={22} />
        </button>
        <button
          type="button"
          className="cl-tool"
          disabled={nextKeyPly === null}
          onClick={() => nextKeyPly !== null && ctl.jump(nextKeyPly)}
        >
          Next key moment
          <Icon name="next" size={18} />
        </button>
      </div>
      <MoveList ctl={ctl} iconSize={22} />
      <div className="cl-graph">
        <EvalGraph ctl={ctl} height={84} />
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
