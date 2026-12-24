import { useState } from 'react';
import { formatScore, type ParsedMove } from '@chess-review/core';
import { ClassIcon } from './classes';
import { Icon } from './icons';
import { headline, numbered, type ReviewController } from './useReview';

const LINE_LABEL = { played: 'After it', best: 'Best line', other: 'Second best' };

/** Numbers a line of moves: "13… Nxe4 14. Bb4 Re8". */
const lineText = (line: ParsedMove[]): string =>
  line.map((move, i) => (move.color === 'white' || i === 0 ? numbered(move) : move.san)).join(' ');

/** The only place with words about a move: verdict, eval and, on demand, the explanation. */
export function Feedback({ ctl }: { ctl: ReviewController }) {
  const [explained, setExplained] = useState(false);
  const { current, score, ply, last } = ctl;
  const review = current?.review ?? null;

  return (
    <div className="cl-card">
      <div className="cl-bubble">
        <div className="cl-verdict" aria-live="polite">
          {review ? (
            <ClassIcon type={review.classification} size={40} />
          ) : (
            <span className="cl-badge">
              <Icon name={current ? 'clock' : 'play'} size={26} />
            </span>
          )}
          <p className="cl-headline">{headline(ctl)}</p>
          <p className="cl-played">
            {current
              ? `Played: ${numbered(current.move)}`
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
        {explained && current && review && (
          <div className="cl-explanation" key={ply}>
            <p>{review.explanation}</p>
            {review.lines.map(({ kind, moves }) => (
              <p key={kind}>
                <span className="cl-line-label">{LINE_LABEL[kind]}</span>
                {lineText(moves)}
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="cl-actions">
        <button
          type="button"
          className="cl-btn"
          aria-expanded={explained && review !== null}
          disabled={!review}
          onClick={() => setExplained(!explained)}
        >
          Explain
        </button>
        <button
          type="button"
          className="cl-btn cl-btn-primary"
          disabled={ply === last}
          onClick={ctl.next}
        >
          Next
        </button>
      </div>
    </div>
  );
}
