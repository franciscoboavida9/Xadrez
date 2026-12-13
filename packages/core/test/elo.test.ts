import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATIONS,
  CONFIG,
  MAIA_GRID,
  estimateElo,
  maiaFeatures,
  predict,
  roundElo,
  statsFeatures,
  type Classification,
  type MaiaResult,
  type PlayerStats,
} from '../src';
import model from '../src/elo/model.json';

function player(
  accuracy: number,
  acpl: number,
  counts: Partial<Record<Classification, number>> = {},
  moves = 40,
): PlayerStats {
  const none = Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as PlayerStats['counts'];
  return { accuracy, acpl, moves, counts: { ...none, ...counts } };
}
const clean = player(95, 12, { best: 30, good: 10 });
const sloppy = player(60, 120, { best: 14, good: 14, mistake: 5, miss: 3, blunder: 4 });
const stats = { white: clean, black: sloppy };

/** A curve with its top at the given rating, shaped like the ones of real games. */
const curve = (top: number) => MAIA_GRID.map((elo) => -2 - 0.3 * ((elo - top) / 1000) ** 2);
const maia = (white: number, black: number): MaiaResult => ({
  curves: { white: curve(white), black: curve(black) },
  moves: { white: 30, black: 30 },
});

describe('rounding', () => {
  it.each([
    [1124, 1150],
    [1100, 1100],
    [1101, 1150],
    [1100.0000000001, 1100],
    [1149.5, 1150],
    [-200, 100],
    [100, 100],
    [2800, 2800],
    [2801, 2800],
  ])('shows %d as %d', (rating, shown) => {
    expect(roundElo(rating)).toBe(shown);
  });

  it('has limits that are multiples of the step themselves', () => {
    expect(CONFIG.elo.step).toBe(50);
    expect(CONFIG.elo.min % CONFIG.elo.step).toBe(0);
    expect(CONFIG.elo.max % CONFIG.elo.step).toBe(0);
  });

  it('applies to every estimate', () => {
    for (let top = 700; top < 2000; top += 37) {
      const { white, black } = estimateElo({ stats, maia: maia(top, 900), timeClass: 'blitz' });
      expect(white! % 50).toBe(0);
      expect(black! % 50).toBe(0);
    }
  });
});

describe('Elo estimate', () => {
  it.each(['bullet', 'blitz', 'rapid'] as const)('ranks better play higher in %s', (timeClass) => {
    const byEngine = estimateElo({ stats, maia: null, timeClass });
    expect(byEngine.white!).toBeGreaterThan(byEngine.black!);
    const byMaia = estimateElo({ stats, maia: maia(1600, 800), timeClass });
    expect(byMaia.white!).toBeGreaterThan(byMaia.black!);
  });

  it('does not depend on the engine when Maia has an answer', () => {
    const swapped = { white: sloppy, black: clean };
    const rating = maia(1300, 1000);
    expect(estimateElo({ stats: swapped, maia: rating, timeClass: 'rapid' })).toEqual(
      estimateElo({ stats, maia: rating, timeClass: 'rapid' }),
    );
  });

  it('falls back to the engine numbers for a player Maia says nothing about', () => {
    const partial: MaiaResult = {
      curves: { white: null, black: curve(1200) },
      moves: { white: 0, black: 30 },
    };
    const estimate = estimateElo({ stats, maia: partial, timeClass: 'blitz' });
    const fallback = estimateElo({ stats, maia: null, timeClass: 'blitz' });
    expect(maiaFeatures(partial, 'white')).toBeNull();
    expect(estimate.white).toBe(fallback.white);
    expect(estimate.black).not.toBe(fallback.black);
  });

  it('says nothing about a player without moves', () => {
    const none = estimateElo({
      stats: { white: player(80, 50, {}, 1), black: player(100, 0, {}, 0) },
      maia: null,
      timeClass: 'blitz',
    });
    expect(none.white).not.toBeNull();
    expect(none.black).toBeNull();
  });

  it('stays within the limits', () => {
    const extreme: MaiaResult = {
      curves: { white: [-9, -1, -0.1], black: [-0.1, -9, -20] },
      moves: { white: 30, black: 30 },
    };
    const { white, black } = estimateElo({ stats, maia: extreme, timeClass: 'rapid' });
    for (const rating of [white!, black!]) {
      expect(rating).toBeGreaterThanOrEqual(CONFIG.elo.min);
      expect(rating).toBeLessThanOrEqual(CONFIG.elo.max);
    }
  });

  it('is only as sure as the shorter side allows', () => {
    const confidence = (white: number, black: number) =>
      estimateElo({
        stats: { white: player(80, 50, {}, white), black: player(80, 50, {}, black) },
        maia: null,
        timeClass: 'blitz',
      }).confidence;
    expect(confidence(40, CONFIG.elo.shortGameMoves - 1)).toBe('low');
    expect(confidence(29, 40)).toBe('medium');
    expect(confidence(30, 30)).toBe('high');
  });

  it('treats daily and unknown games like rapid', () => {
    const simple = { base: { bullet: 1, blitz: 2, rapid: 3 }, weights: [10] };
    expect(predict(simple, [1], 'bullet')).toBe(11);
    expect(predict(simple, [1], 'blitz')).toBe(12);
    for (const time of ['rapid', 'daily', 'unknown'] as const)
      expect(predict(simple, [1], time)).toBe(13);
  });
});

describe('fitted constants', () => {
  it('have one weight per feature', () => {
    expect(model.maia.weights).toHaveLength(maiaFeatures(maia(1000, 1000), 'white')!.length);
    expect(model.stats.weights).toHaveLength(statsFeatures(clean).length);
    // Losing more per move lowers the estimate.
    expect(model.stats.weights[0]).toBeLessThan(0);
  });
});
