import { useMemo, type CSSProperties } from 'react';
import { formatScore, lineMoves, type PositionEval } from '@chess-review/core';
import { LIVE } from '../engine/stockfish';
import { SideLine } from './SideLine';
import { aheadIn, type ReviewController } from './useReview';

/** Half-moves of an engine line that are shown. */
const LENGTH = 9;

/** The engine's best lines for the position on the board. */
export function EngineLines({
  ctl,
  evaluation,
}: {
  ctl: ReviewController;
  evaluation: PositionEval | null;
}) {
  const { fen, path, orientation, follow } = ctl;
  const lines = useMemo(
    () =>
      (evaluation?.lines ?? []).map(({ score, pv }) => ({
        score,
        moves: lineMoves(fen, pv.slice(0, LENGTH), path.moves.length + 1),
      })),
    [evaluation, fen, path],
  );
  return (
    <div className="cl-engine" style={{ '--rows': LIVE.lines } as CSSProperties}>
      {lines.map(({ score, moves }, i) => (
        <div key={i} className="cl-engine-line">
          <span className="cl-eval" data-ahead={aheadIn(score)}>
            {formatScore(score)}
          </span>
          <SideLine
            moves={moves}
            at={0}
            review={null}
            orientation={orientation}
            onPick={(at) => follow(moves, at)}
          />
        </div>
      ))}
    </div>
  );
}
