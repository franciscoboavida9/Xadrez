import { useState } from 'react';
import { formatScore, type ParsedMove } from '@chess-review/core';
import { ClassIcon } from './classes';
import { Icon } from './icons';
import { headline, type ReviewController } from './useReview';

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
          <p className="cl-headline">
            {current && !review ? 'Analysing this move…' : headline(ctl)}
          </p>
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
