import { NO_FILTER, type GameFilter } from './games';

interface Left {
  /** Oldest month shown, "yyyy/mm". */
  oldest: string | null;
  filter: GameFilter;
  scroll: number;
}
const lists = new Map<string, Left>();

/** Where a player's list was left, so coming back to it shows the same place. */
export function leftOf(username: string): Left {
  const key = username.toLowerCase();
  const left = lists.get(key) ?? { oldest: null, filter: NO_FILTER, scroll: 0 };
  lists.set(key, left);
  return left;
}
