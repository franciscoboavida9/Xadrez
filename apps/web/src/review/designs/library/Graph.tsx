import { EvalGraph } from '../../EvalGraph';
import type { ReviewController } from '../../useReview';

const CORNER = 'var(--graph-radius)';

/** The eval graph, with the part that is not analysed yet veiled, so it does not look lost. */
export function Graph({ ctl, height }: { ctl: ReviewController; height: number }) {
  const known = Math.max(0, ctl.review.evals.length - 1) / Math.max(1, ctl.last);
  return (
    <div className="library-graph relative">
      <EvalGraph ctl={ctl} height={height} />
      {!ctl.analysis.done && known < 1 && (
        <div
          aria-hidden="true"
          className="library-veil"
          style={{
            left: `${known * 100}%`,
            borderRadius: known ? `0 ${CORNER} ${CORNER} 0` : CORNER,
          }}
        />
      )}
    </div>
  );
}
