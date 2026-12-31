import { formatScore } from '@chess-review/core';
import { useSettings } from '../settings';
import { useStacked } from '../stacked';
import { answerOf } from './answer';
import { ClassIcon, classColor, CLASS_LABEL } from './classes';
import { Icon } from './icons';
import type { RetryView } from './retry';
import { aheadIn, headline, numbered, type OnBoard, type ReviewController } from './useReview';

/** What the verdict does not say yet: the explanation without the label in front. */
function reason(on: OnBoard, bestLine: boolean, opening: string | undefined): string {
  const { review } = on;
  const { explanation } = answerOf(on, bestLine);
  if (!review || !explanation || ['best', 'forced'].includes(review.classification)) return '';
  if (review.classification === 'book') return opening ?? '';
  const text = explanation.replace(`${CLASS_LABEL[review.classification]}: `, '');
  return text[0]!.toUpperCase() + text.slice(1);
}

/** The only place with words about a move, of the game or of a line the user tries. */
export function Feedback({
  ctl,
  on,
  retry,
  opening,
}: {
  ctl: ReviewController;
  on: OnBoard;
  retry: RetryView | null;
  /** Of the game, or of the open line. */
  opening: string | undefined;
}) {
  const { move, review, score } = on;
  const { bestLine } = useSettings();
  const looking = retry?.status === 'looking';
  // Until it is solved the score is that of the game's move, for the bar next to the board.
  const scored = retry ? retry.status === 'solved' : review || !move;
  const tried = retry && ctl.game.moves[retry.ply - 1]!;
  const text = move ? reason(on, bestLine, opening) : opening;
  return (
    <div
      className="cl-bubble"
      style={review ? { borderLeftColor: classColor(review.classification) } : undefined}
    >
      <div className="cl-verdict" aria-live={ctl.playing ? 'off' : 'polite'}>
        {review ? (
          <ClassIcon type={review.classification} size={30} />
        ) : (
          <span className="cl-badge">
            <Icon name={looking ? 'retry' : move ? 'clock' : 'play'} size={20} />
          </span>
        )}
        <p className="cl-headline">
          {looking
            ? 'Find a better move'
            : retry?.status === 'failed'
              ? `${move!.san} could not be checked`
              : headline(on)}
        </p>
        {scored && (
          <span className="cl-eval" data-ahead={aheadIn(score)}>
            {formatScore(score)}
          </span>
        )}
        <p className="cl-reason">
          {looking
            ? `${tried!.color === ctl.you ? 'You' : ctl.record[tried!.color].name} played ${tried!.san}.`
            : text}
        </p>
      </div>
    </div>
  );
}

/** What to do with the move on the board. */
export function Actions({
  ctl,
  on,
  retry,
}: {
  ctl: ReviewController;
  on: OnBoard;
  retry: RetryView | null;
}) {
  const { side } = ctl;
  const stacked = useStacked();
  const { bestLine } = useSettings();
  const { better, named, line } = answerOf(on, bestLine);

  const showBest = () => {
    if (better)
      ctl.showLine(on.review?.lines.find(({ kind }) => kind === 'best')?.moves ?? [better], 1);
  };

  if (retry && retry.status !== 'solved')
    return (
      <div className="cl-actions" data-retry="true">
        <button
          type="button"
          className="cl-btn"
          disabled={retry.status !== 'looking' || retry.hint.length > 2}
          onClick={ctl.hint}
        >
          <Icon name="bulb" size={20} />
          Hint
        </button>
        <button type="button" className="cl-btn" onClick={ctl.back}>
          <Icon name="close" size={20} />
          Stop
        </button>
        {(retry.status === 'wrong' || retry.status === 'failed') && (
          <button
            type="button"
            className="cl-btn cl-btn-primary"
            onClick={() => ctl.retryMove(retry.ply)}
          >
            Try again
          </button>
        )}
      </div>
    );
  return (
    <div className="cl-actions">
      {/* Phones keep its place, so the other buttons do not move under the finger. */}
      {(stacked || !side) && (
        <button
          type="button"
          className="cl-btn"
          disabled={side !== null || !line}
          onClick={() => line && ctl.showLine(line.moves, 1, true)}
        >
          <Icon name="bulb" size={20} />
          Explain
        </button>
      )}
      <button
        type="button"
        className="cl-btn"
        disabled={!better}
        title={named ? numbered(named) : undefined}
        onClick={showBest}
      >
        <Icon name="star" size={20} />
        Best
      </button>
      <button
        type="button"
        className="cl-btn"
        disabled={!ctl.canRetry}
        onClick={() => ctl.retryMove(ctl.ply)}
      >
        <Icon name="retry" size={20} />
        Retry
      </button>
      {retry && retry.ply < ctl.last ? (
        <button
          type="button"
          className="cl-btn cl-btn-primary"
          onClick={() => ctl.jump(retry.ply + 1)}
        >
          Next
        </button>
      ) : side ? (
        <button type="button" className="cl-btn cl-btn-primary" onClick={ctl.back}>
          <Icon name="play" size={18} />
          Resume
        </button>
      ) : (
        <button
          type="button"
          className="cl-btn cl-btn-primary"
          disabled={!ctl.canNext}
          onClick={ctl.next}
        >
          Next
        </button>
      )}
    </div>
  );
}
