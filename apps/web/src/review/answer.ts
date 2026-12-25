import type { OnBoard } from './useReview';

/**
 * The better move for the one on the board, and what the review tells about it. Unless `shown`, only
 * the Best button still knows it: nothing else may name it, draw it or play it.
 */
export function answerOf({ move, review }: OnBoard, shown: boolean) {
  const best = review?.classification === 'book' ? null : review?.best;
  const better = best && best.uci !== move?.uci ? best : null;
  return {
    better,
    /** For the arrow on the board, and the name under the Best button. */
    named: shown ? better : null,
    /** What Explain plays. */
    line: review?.lines.find(({ kind }) => shown || kind !== 'best'),
    explanation: (shown ? review?.explanation : review?.unnamed) ?? '',
  };
}
