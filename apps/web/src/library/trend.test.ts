import { describe, expect, it } from 'vitest';
import type { GameInfo } from '../storage';
import { matches, NO_FILTER } from './games';
import type { GameNumbers } from './result';
import { averages, figureOf, minutesLeft, playedGames, worstBlunders } from './trend';

/** Game number `n`, played on day `n`, with "me" as White. */
const game = (n: number, change: Partial<GameInfo> = {}) =>
  ({
    id: String(n),
    playedAt: n,
    white: { name: 'Me', rating: 700 + n },
    black: { name: 'other', rating: 900 },
    timeClass: 'blitz',
    opening: null,
    ...change,
  }) as GameInfo;
const asBlack = { white: { name: 'other', rating: 900 }, black: { name: 'me', rating: 650 } };
const numbers = (loss: number | null, change: Partial<GameNumbers> = {}): GameNumbers => ({
  accuracy: { white: 70, black: 50 },
  elo: { white: 800, black: 600 },
  tooShort: false,
  blunder: { white: loss === null ? null : ({ loss } as never), black: { loss: 1 } as never },
  ...change,
});

describe('averages', () => {
  it('takes the last ten, or as many as there are', () => {
    expect(averages([1, 2, 6])).toEqual([1, 1.5, 3]);
    expect(averages([100, ...Array<number>(10).fill(5)]).at(-1)).toBe(5);
  });

  it('skips what is missing', () => {
    expect(averages([null, 4, null, 8])).toEqual([null, 4, 4, 6]);
  });
});

describe('figureOf', () => {
  it('compares the last ten games with the ten before them', () => {
    const values = [...Array<number>(10).fill(60), ...Array<number>(10).fill(75)];
    expect(figureOf(values)).toEqual({ now: 75, change: 15 });
  });

  it('has no change until there were five games before', () => {
    expect(figureOf([50])).toEqual({ now: 50, change: null });
    expect(figureOf(Array<number>(14).fill(50)).change).toBeNull();
    expect(figureOf(Array<number>(15).fill(50)).change).toBe(0);
  });
});

describe('playedGames', () => {
  it('has the side of the player, oldest first', () => {
    const results = new Map([
      ['1', numbers(null)],
      ['2', numbers(null)],
    ]);
    const played = playedGames([game(2, asBlack), game(1)], results, 'me');
    expect(
      played.map(({ game, accuracy, elo, rating }) => [game.id, accuracy, elo, rating]),
    ).toEqual([
      ['1', 70, 800, 701],
      ['2', 50, 600, 650],
    ]);
  });

  it('leaves out games that are too short, not analysed or still worked out', () => {
    const results = new Map([
      ['1', numbers(null, { tooShort: true })],
      ['2', null],
    ]);
    expect(playedGames([game(1), game(2), game(3)], results, 'me')).toEqual([]);
  });

  it('follows the filters', () => {
    const games = [game(1), game(2, { timeClass: 'rapid' }), game(3, asBlack)];
    const results = new Map(games.map(({ id }) => [id, numbers(null)]));
    const ids = (filter: Partial<typeof NO_FILTER>) =>
      playedGames(
        games.filter((g) => matches(g, { ...NO_FILTER, ...filter }, 'me')),
        results,
        'me',
      ).map((played) => played.game.id);
    expect(ids({})).toEqual(['1', '2', '3']);
    expect(ids({ speed: 'blitz' })).toEqual(['1', '3']);
    expect(ids({ speed: 'blitz', color: 'black' })).toEqual(['3']);
  });
});

describe('worstBlunders', () => {
  it("takes the player's own, the worst first and of equal ones the newest", () => {
    const games = [game(1), game(2), game(3), game(4), game(5, asBlack)];
    const results = new Map([
      ['1', numbers(0.5)],
      ['2', numbers(0.9)],
      ['3', numbers(0.5)],
      ['4', numbers(null)],
      ['5', numbers(0.2)],
    ]);
    const ids = (count: number) =>
      worstBlunders(games, results, 'me', count).map((blunder) => blunder.game.id);
    expect(ids(5)).toEqual(['5', '2', '3', '1']);
    expect(ids(2)).toEqual(['5', '2']);
  });
});

describe('minutesLeft', () => {
  const left = (waiting: number, done: number, seconds: number) =>
    minutesLeft({ waiting: Array<string>(waiting).fill(''), done, seconds }, 10);

  it('starts with the guess and moves to what the games take', () => {
    expect(left(60, 0, 0)).toBe(10);
    expect(left(60, 28, 28 * 25)).toBe(24);
    // One quick game hardly changes the guess.
    expect(left(60, 1, 1)).toBe(7);
  });

  it('never says that no time is left', () => {
    expect(left(1, 0, 0)).toBe(1);
  });
});
