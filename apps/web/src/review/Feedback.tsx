import { formatScore, type Line } from '@chess-review/core';
import { ClassIcon, CLASS_LABEL } from './classes';
import { Icon } from './icons';
import { aheadIn, headline, numbered, type OnBoard, type ReviewController } from './useReview';

/** What the verdict does not say yet: the explanation without the label in front. */
function reason({ review }: OnBoard, opening: string | undefined): string {
  if (!review || review.classification === 'best') return '';
  if (review.classification === 'book') return opening ?? '';
  const text = review.explanation.replace(`${CLASS_LABEL[review.classification]}: `, '');
  return text[0]!.toUpperCase() + text.slice(1);
}

/** The only place with words about a move, of the game or of a line the user tries. */
export function Feedback({ ctl, on }: { ctl: ReviewController; on: OnBoard }) {
  const { side } = ctl;
  const { move, review, score } = on;
  const lines = review?.lines ?? [];
  const best = review?.best;
  const better = best && best.uci !== move?.uci && review.classification !== 'book' ? best : null;

  /** Shows a line that hangs from the position before the move on the board, or after it. */
  const show = ({ kind, moves }: Line, autoplay: boolean) => {
    const before = side ? side.moves.slice(0, side.at - (kind === 'played' ? 0 : 1)) : [];
    ctl.showLine([...before, ...moves], before.length + 1, autoplay);
  };
  const showBest = () => {
    if (better)
      show(lines.find(({ kind }) => kind === 'best') ?? { kind: 'best', moves: [better] }, false);
  };

  return (
    <div className="cl-card">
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
      <div className="cl-actions">
        {!side && (
          <button
            type="button"
            className="cl-btn"
            disabled={!lines[0]}
            onClick={() => lines[0] && show(lines[0], true)}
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
    </div>
  );
}
