import type { GameFilter } from './games';
import { NO_FILTER } from './games';

/** Where the list was left, so coming back from a game shows the same place. */
export const left = {
  username: '',
  /** Of the tab that was open. */
  path: '/',
  oldest: null as string | null,
  filter: NO_FILTER as GameFilter,
  scroll: 0,
};
