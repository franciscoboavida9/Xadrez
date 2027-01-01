import { store, type MonthRecord } from '../storage';

/** "yyyy/mm" of a date, in UTC like chess.com's archives. */
export const monthOf = (time: number): string =>
  new Date(time).toISOString().slice(0, 7).replace('-', '/');
/** `count` months later, or earlier when negative. */
export const shiftMonth = (month: string, count: number): string =>
  monthOf(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + count));

/** When a "yyyy/mm" month starts, in milliseconds. */
export const startOfMonth = (month: string): number =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1);

export const userOf = (player: string) => player.trim().toLowerCase();

/** The saved months of one player, by "yyyy/mm". */
export async function savedMonths(user: string): Promise<Map<string, MonthRecord>> {
  const records = (await store.listMonths()).filter((m) => m.id.startsWith(`${user}/`));
  return new Map(records.map((m) => [m.id.slice(user.length + 1), m]));
}

/** Some games end before the first move. */
export const hasMoves = (pgn: string) => /\b1\. /.test(pgn);
