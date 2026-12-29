import { CONFIG } from '@chess-review/core';
import { minutesLeft, queue, useQueue } from '../analysis/queue';
import { IS_PHONE } from '../engine/stockfish';
import { Icon } from '../review/icons';
import { useSettings } from '../settings';

/** What a game takes in the background in Fast, until some are done. */
const FIRST_SECONDS = IS_PHONE ? 35 : 10;

/** Analyses many games in the background: a button, and while it runs how far it is. */
export function AnalyseGames({
  todo,
}: {
  /** The games of the list that are not analysed yet. */
  todo: string[];
}) {
  const { waiting } = useQueue();
  if (waiting.length > 0) return <Running />;
  if (!todo.length) return null;
  const name = `Analyse ${todo.length} game${todo.length === 1 ? '' : 's'}`;
  return (
    <button
      type="button"
      className="cl-btn"
      aria-label={name}
      title={name}
      onClick={() => queue.add(todo)}
    >
      <Icon name="engine" size={18} />
      Analyse {todo.length}
    </button>
  );
}

function Running() {
  const state = useQueue();
  const { strength } = useSettings();
  const { total, waiting, paused } = state;
  const done = total - waiting.length;
  const { nodes } = CONFIG.search;
  const first = (FIRST_SECONDS * nodes[strength]) / nodes.fast;
  const pause = paused ? 'Go on' : 'Pause';
  return (
    <div className="cl-batch" data-paused={paused}>
      <strong>
        {done} / {total}
      </strong>
      <div
        role="progressbar"
        aria-label="Analysis"
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <span style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <span>{paused ? 'Paused' : `${minutesLeft(state, first)} min`}</span>
      <button
        type="button"
        className="cl-tool"
        aria-label={pause}
        title={pause}
        onClick={() => (paused ? queue.resume() : queue.pause())}
      >
        <Icon name={paused ? 'play' : 'pause'} />
      </button>
      <button
        type="button"
        className="cl-tool"
        aria-label="Cancel"
        title="Cancel"
        onClick={() => queue.cancel()}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
