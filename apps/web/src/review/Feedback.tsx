import { formatScore } from '@chess-review/core';
import { useStacked } from '../stacked';
import { ClassIcon, CLASS_LABEL } from './classes';
import { Icon } from './icons';
import { aheadIn, headline, numbered, type OnBoard, type ReviewController } from './useReview';

/** What the verdict does not say yet: the explanation without the label in front. */
function reason({ review }: OnBoard, opening: string | undefined): string {
  if (!review?.explanation || review.classification === 'best') return '';
  if (review.classification === 'book') return opening ?? '';
  const text = review.explanation.replace(`${CLASS_LABEL[review.classification]}: `, '');
  return text[0]!.toUpperCase() + text.slice(1);
}

/** The only place with words about a move, of the game or of a line the user tries. */
export function Feedback({ ctl, on }: { ctl: ReviewController; on: OnBoard }) {
  const { move, review, score } = on;
  return (
    <div className="cl-bubble">
      <div className="cl-verdict" aria-live={ctl.playing ? 'off' : 'polite'}>
        {review ? (
          <ClassIcon type={review.classification} size={30} />
        ) : (
          <span className="cl-badge">
            <Icon name={move ? 'clock' : 'play'} size={20} />
          </span>
        )}
        <p className="cl-headline">{headline(on)}</p>
        {(review || !move) && (
          <span className="cl-eval" data-ahead={aheadIn(score)}>
            {formatScore(score)}
          </span>
        )}
        <p className="cl-reason">
          {move ? reason(on, ctl.review.opening?.name) : ctl.review.opening?.name}
        </p>
      </div>
    </div>
  );
}

/** What to do with the move on the board. */
export function Actions({ ctl, on: { move, review } }: { ctl: ReviewController; on: OnBoard }) {
  const { side } = ctl;
  const stacked = useStacked();
  const lines = review?.lines ?? [];
  const best = review?.best;
  const better = best && best.uci !== move?.uci && review.classification !== 'book' ? best : null;

  const showBest = () => {
    if (better) ctl.showLine(lines.find(({ kind }) => kind === 'best')?.moves ?? [better], 1);
  };

  return (
    <div className="cl-actions">
      {/* Phones keep its place, so the other buttons do not move under the finger. */}
      {(stacked || !side) && (
        <button
          type="button"
          className="cl-btn"
          disabled={side !== null || !lines[0]}
          onClick={() => lines[0] && ctl.showLine(lines[0].moves, 1, true)}
        >
          <Icon name="bulb" size={20} />
          Explain
        </button>
      )}
      <button
        type="button"
        className="cl-btn"
        disabled={!better}
        title={better ? numbered(better) : undefined}
        onClick={showBest}
      >
        <Icon name="star" size={20} />
        Best
      </button>
      {side ? (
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
