import { describe, expect, it } from 'vitest';
import { CLASSIFICATIONS, CONFIG, estimateElo, type PlayerStats, type TimeClass } from '../src';

const player = (accuracy: number, moves = 40): PlayerStats => ({
  accuracy,
  moves,
  acpl: 50,
  counts: Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as PlayerStats['counts'],
});
/** Estimate for White. */
const estimate = (rating: number | null, accuracy: number, timeClass: TimeClass = 'blitz') =>
  estimateElo({
    stats: { white: player(accuracy), black: player(70) },
    ratings: { white: rating, black: 900 },
    timeClass,
  }).white;
const typicalAccuracy = (rating: number, timeClass: 'bullet' | 'blitz' | 'rapid') => {
  const { start, perPoint } = CONFIG.elo.typicalError[timeClass];
  return 100 - Math.exp(start + perPoint * rating);
};

describe('Elo estimate', () => {
  it.each(['bullet', 'blitz', 'rapid'] as const)(
    'is the real rating after a typical %s game',
    (timeClass) => {
      for (const rating of [400, 950, 1500])
        expect(estimate(rating, typicalAccuracy(rating, timeClass), timeClass)).toBe(rating);
    },
  );

  it('goes up with accuracy, and faster near 100%', () => {
    const at = [40, 60, 75, 85, 90, 95].map((accuracy) => estimate(950, accuracy)!);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[5]! - at[4]!).toBeGreaterThan(at[2]! - at[1]!);
  });

  it('gives a 950 player with 95% well above 1300, and stays near 950 for an average game', () => {
    expect(estimate(950, 95)).toBeGreaterThan(1400);
    expect(estimate(950, 95)).toBeLessThan(1900);
    expect(Math.abs(estimate(950, 77)! - 950)).toBeLessThan(100);
  });

  it('stays within the limits', () => {
    expect(estimate(2700, 100)).toBe(CONFIG.elo.max);
    expect(estimate(120, 5)).toBe(CONFIG.elo.min);
  });

  it('says nothing without a real rating or without moves', () => {
    expect(estimate(null, 80)).toBeNull();
    const none = estimateElo({
      stats: { white: player(80, 1), black: player(0, 0) },
      ratings: { white: 900, black: 900 },
      timeClass: 'blitz',
    });
    expect(none.black).toBeNull();
    expect(none.white).not.toBeNull();
  });

  it('treats daily and unknown games like rapid', () => {
    for (const time of ['daily', 'unknown'] as const)
      expect(estimate(950, 88, time)).toBe(estimate(950, 88, 'rapid'));
  });

  it('is only as sure as the shorter side allows', () => {
    const confidence = (white: number, black: number) =>
      estimateElo({
        stats: { white: player(80, white), black: player(80, black) },
        ratings: { white: 900, black: 900 },
        timeClass: 'blitz',
      }).confidence;
    expect(confidence(40, CONFIG.elo.shortGameMoves - 1)).toBe('low');
    expect(confidence(29, 40)).toBe('medium');
    expect(confidence(30, 30)).toBe('high');
  });
});
