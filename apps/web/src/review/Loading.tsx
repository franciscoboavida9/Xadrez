import type { ReviewController } from './useReview';

/** On phones, before the summary: the game while it is analysed. */
export function Loading({ ctl }: { ctl: ReviewController }) {
  return <section className="cl-loading">{Math.round(ctl.analysis.percent)}%</section>;
}
