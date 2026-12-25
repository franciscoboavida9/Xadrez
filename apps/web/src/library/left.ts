import { NO_FILTER, type GameFilter } from './games';
import type { Figure } from './trend';

/** Where the list was left, so coming back from a game shows the same place. */
export const left = {
  username: '',
  /** Of the tab that was open. */
  path: '/',
  oldest: null as string | null,
  filter: NO_FILTER as GameFilter,
  scroll: 0,
  /** In Progress: the figure with the chart, the blunder that is shown, and how far it is scrolled. */
  figure: 'accuracy' as Figure,
  blunder: 0,
  progressScroll: 0,
};
