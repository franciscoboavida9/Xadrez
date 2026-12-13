import { useState } from 'react';
import { formatScore, type ParsedMove } from '@chess-review/core';
import { ClassIcon } from '../../classes';
import { headline, type Retry, type ReviewController } from '../../useReview';
import { Icon, type IconName } from './icons';

const LINE_LENGTH = 8;

const numbered = (moveNumber: number, color: ParsedMove['color'], san: string) =>
  `${moveNumber}${color === 'white' ? '.' : '…'} ${san}`;

/** Numbers a line of moves that starts where `move` was played: "13… Nxe4 14. Bb4 Re8". */
function lineText(move: ParsedMove, line: string[]): string {
  const offset = move.color === 'white' ? 0 : 1;
  return line
    .slice(0, LINE_LENGTH)
    .map((san, i) => {
      const white = (i + offset) % 2 === 0;
      if (!white && i > 0) return san;
      return numbered(
        move.moveNumber + Math.floor((i + offset) / 2),
        white ? 'white' : 'black',
        san,
      );
    })
    .join(' ');
}

/** The only place with words about a move: verdict, eval and, on demand, the explanation. */
export function Feedback({ ctl }: { ctl: ReviewController }) {
  const [explained, setExplained] = useState(false);
  const { current, retry, score, ply, last } = ctl;

  const review = current?.review ?? null;

  if (retry)
    return (
      <div className="cl-card">
        <RetryVerdict retry={retry} />
        <div className="cl-actions">
          <button type="button" className="cl-btn" onClick={ctl.stopRetry}>
            {retry.status === 'right' ? 'Back to the game' : 'Show the answer'}
          </button>
          <NextButton ctl={ctl} />
        </div>
      </div>
    );

  return (
    <div className="cl-card">
      <div className="cl-verdict" aria-live="polite">
        {review ? (
          <ClassIcon type={review.classification} size={46} />
        ) : (
          <Badge icon={current ? 'clock' : 'play'} tone="neutral" />
        )}
        <p className="cl-headline">{current && !review ? 'Analysing this move…' : headline(ctl)}</p>
        <p className="cl-played">
          {current
            ? `Played: ${numbered(current.move.moveNumber, current.move.color, current.move.san)}`
            : (ctl.review.opening?.name ?? `${last} half-moves`)}
        </p>
        {(review || !current) && (
          <span
            className="cl-eval"
            data-ahead={score.kind === 'mate' ? score.winner : score.cp < 0 ? 'black' : 'white'}
          >
            {formatScore(score)}
          </span>
        )}
      </div>
      <div className="cl-actions">
        <div className="cl-actions-left">
          <button
            type="button"
            className="cl-btn"
            aria-expanded={explained && review !== null}
            disabled={!review}
            onClick={() => setExplained(!explained)}
          >
            Explain
          </button>
          {ctl.canRetry && (
            <button type="button" className="cl-btn" onClick={ctl.startRetry}>
              Retry
            </button>
          )}
        </div>
        <NextButton ctl={ctl} />
      </div>
      {explained && current && review && (
        <div className="cl-explanation" key={ply}>
          <p>{review.explanation}</p>
          {review.bestLine.length > 0 && (
            <p>
              <span className="cl-line-label">Best line</span>
              {lineText(current.move, review.bestLine)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function NextButton({ ctl }: { ctl: ReviewController }) {
  return (
    <button
      type="button"
      className="cl-btn cl-btn-primary"
      disabled={ctl.ply === ctl.last}
      onClick={ctl.next}
    >
      Next
    </button>
  );
}

type Tone = 'neutral' | 'good' | 'bad';

function Badge({ icon, tone }: { icon: IconName; tone: Tone }) {
  return (
    <span className="cl-badge" data-tone={tone}>
      <Icon name={icon} size={26} />
    </span>
  );
}

const RETRY_VIEW: Record<Retry['status'], { icon: IconName; tone: Tone; hint: string }> = {
  waiting: {
    icon: 'target',
    tone: 'neutral',
    hint: 'Drag a piece, or click it and then its square',
  },
  checking: { icon: 'clock', tone: 'neutral', hint: 'The engine is looking at your move' },
  wrong: { icon: 'cross', tone: 'bad', hint: 'There is something better. Try again' },
  right: { icon: 'tick', tone: 'good', hint: 'That is the move to find' },
};

function RetryVerdict({ retry }: { retry: Retry }) {
  const { icon, tone, hint } = RETRY_VIEW[retry.status];
  const title = {
    waiting: 'Find a better move',
    checking: `Checking ${retry.san}…`,
    wrong: `${retry.san} is not it`,
    right: `${retry.san} is right`,
  }[retry.status];
  return (
    <div className="cl-verdict" aria-live="polite">
      <Badge icon={icon} tone={tone} />
      <p className="cl-headline">{title}</p>
      <p className="cl-played">{hint}</p>
    </div>
  );
}
