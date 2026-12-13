import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATIONS,
  CONFIG,
  MAIA_GRID,
  estimateElo,
  maiaFeatures,
  predict,
  type Classification,
  type MaiaResult,
  type PlayerStats,
} from '../src';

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

/** A curve with its top at the given rating, shaped like the ones of real games. */
const curve = (top: number) => MAIA_GRID.map((elo) => -2 - 0.3 * ((elo - top) / 1000) ** 2);
const maia = (white: number, black: number): MaiaResult => ({
  curves: { white: curve(white), black: curve(black) },
  moves: { white: 30, black: 30 },
});

describe('Elo estimate', () => {
  it.each(['bullet', 'blitz', 'rapid'] as const)('ranks better play higher in %s', (timeClass) => {
    const stats = { white: clean, black: sloppy };
    const byEngine = estimateElo({ stats, maia: null, timeClass });
    expect(byEngine.white).toBeGreaterThan(byEngine.black);
    const byMaia = estimateElo({ stats, maia: maia(1600, 800), timeClass });
    expect(byMaia.white).toBeGreaterThan(byMaia.black);
  });

  it('falls back to the engine numbers for a player Maia says nothing about', () => {
    const stats = { white: clean, black: sloppy };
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

  it('stays within the limits', () => {
    const extreme: MaiaResult = {
      curves: { white: [-9, -1, -0.1], black: [-0.1, -9, -20] },
      moves: { white: 30, black: 30 },
    };
    const { white, black } = estimateElo({
      stats: { white: clean, black: sloppy },
      maia: extreme,
      timeClass: 'rapid',
    });
    for (const rating of [white, black]) {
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
    const model = { base: { bullet: 1, blitz: 2, rapid: 3 }, weights: [10] };
    expect(predict(model, [1], 'bullet')).toBe(11);
    expect(predict(model, [1], 'blitz')).toBe(12);
    for (const time of ['rapid', 'daily', 'unknown'] as const)
      expect(predict(model, [1], time)).toBe(13);
  });
});
