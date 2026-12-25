import { NO_FILTER, type GameFilter } from './games';
import type { Figure } from './trend';

/** The places inside both tabs, by path. */
const top = () => ({ scroll: { '/': 0, '/progress': 0 }, blunder: 0 });

/** Where the list was left, so coming back from a game shows the same place. */
export const left = {
  username: '',
  /** Of the tab that was open. */
  path: '/' as '/' | '/progress',
  oldest: null as string | null,
  filter: NO_FILTER as GameFilter,
  /** In Progress: the figure with the chart; `blunder` is the one that is shown. */
  figure: 'accuracy' as Figure,
  ...top(),
};

/** With other games to show, both tabs start at the top. */
export const leaveNothing = () => Object.assign(left, top());
