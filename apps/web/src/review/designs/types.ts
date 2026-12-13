import type { ComponentType } from 'react';
import type { ReviewController } from '../useReview';

/**
 * A review design renders both screens (`ctl.screen`): the summary and the move-by-move review.
 * It owns layout and styling; state, board, move list and graph are shared.
 */
export type ReviewDesign = ComponentType<{ ctl: ReviewController }>;
