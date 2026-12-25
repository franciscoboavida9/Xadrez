import { useState } from 'react';
import { Board } from './Board';
import { BackToGames, PanelHead } from './PanelHead';
import type { ReviewController } from './useReview';

/** The first look's part of the bar, about its part of the work. */
const FIRST_LOOK = 10;

/** On phones, before the summary: the game runs over the board as far as it is analysed. */
export function Loading({ ctl }: { ctl: ReviewController }) {
  const { game, last, orientation, review, analysis } = ctl;
  const known = review.evals.length / (last + 1);
  const percent = analysis.done
    ? 100
    : Math.floor(FIRST_LOOK * known + (1 - FIRST_LOOK / 100) * analysis.percent);
  // An analysis that is tried again may start lower.
  const [shown, setShown] = useState(percent);
  if (percent > shown) setShown(percent);

  const ply = Math.round((shown / 100) * last);
  return (
    <section className="cl-panel cl-loading" aria-label="Analysis">
      <PanelHead title="Xadrez" left={<BackToGames />} />
      <div className="cl-loading-board">
        <Board
          fen={game.moves[ply - 1]?.fenAfter ?? game.initialFen}
          orientation={orientation}
          move={null}
          type={null}
          best={null}
        />
      </div>
      <div
        role="progressbar"
        aria-label="Analysis"
        aria-valuenow={shown}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ transform: `scaleX(${shown / 100})` }} />
        <strong>{shown}%</strong>
      </div>
    </section>
  );
}
