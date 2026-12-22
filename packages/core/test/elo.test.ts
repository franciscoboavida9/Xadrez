import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATIONS,
  CONFIG,
  ELO_FEATURES,
  MAIA_GRID,
  eloFeatures,
  estimateElo,
  parsePgn,
  parseTimeControl,
  predict,
  predictBlended,
  roundElo,
  statsFeatures,
  type Classification,
  type Color,
  type EloInput,
  type MaiaResult,
  type ParsedGame,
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

/** A game without clock readings: only the clock features look at the moves. */
const game = parsePgn('[TimeControl "180+2"]\n\n1. e4 e5 2. Nf3 Nc6 *');
type Given = Pick<EloInput, 'stats' | 'maia' | 'timeClass'> & Partial<EloInput>;
const estimate = (input: Given) => estimateElo({ game, paired: false, ...input });
const features = (rating: MaiaResult, color: Color, paired: boolean) =>
  eloFeatures(rating, game, color, paired);

describe('rounding', () => {
  it.each([
    [1124, 1100],
    [1125, 1150],
    [1100, 1100],
    [1101, 1100],
    [1074.9, 1050],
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
      for (const paired of [false, true]) {
        const { white, black } = estimate({
          stats,
          maia: maia(top, 900),
          timeClass: 'blitz',
          paired,
        });
        expect(white! % 50).toBe(0);
        expect(black! % 50).toBe(0);
      }
    }
  });
});

describe('Elo estimate', () => {
  it.each(['bullet', 'blitz', 'rapid'] as const)('ranks better play higher in %s', (timeClass) => {
    const byEngine = estimate({ stats, maia: null, timeClass });
    expect(byEngine.white!).toBeGreaterThan(byEngine.black!);
    const byMaia = estimate({ stats, maia: maia(1600, 800), timeClass });
    expect(byMaia.white!).toBeGreaterThan(byMaia.black!);
    const paired = estimate({ stats, maia: maia(1600, 800), timeClass, paired: true });
    // Paired players are close in rating, so the gap shrinks, but the order stays.
    expect(paired.white!).toBeGreaterThanOrEqual(paired.black!);
  });

  it('ranks a curve that tops higher higher', () => {
    const at = (top: number) =>
      estimate({ stats, maia: maia(top, top), timeClass: 'blitz' }).white!;
    expect(at(800)).toBeLessThan(at(1400));
    expect(at(1400)).toBeLessThan(at(2000));
  });

  it('does not depend on the engine when Maia has an answer', () => {
    const swapped = { white: sloppy, black: clean };
    const rating = maia(1300, 1000);
    expect(estimate({ stats: swapped, maia: rating, timeClass: 'rapid' })).toEqual(
      estimate({ stats, maia: rating, timeClass: 'rapid' }),
    );
  });

  it('falls back to the engine numbers for a player Maia says nothing about', () => {
    const partial: MaiaResult = {
      curves: { white: null, black: curve(1200) },
      moves: { white: 0, black: 30 },
    };
    const withMaia = estimate({ stats, maia: partial, timeClass: 'blitz' });
    const fallback = estimate({ stats, maia: null, timeClass: 'blitz' });
    expect(features(partial, 'white', false)).toBeNull();
    expect(withMaia.white).toBe(fallback.white);
    expect(withMaia.white).toBe(roundElo(predict(model.stats, statsFeatures(clean), 'blitz')));
    expect(withMaia.black).not.toBe(fallback.black);
  });

  it('counts the opponent’s moves only in a paired game', () => {
    const rating = maia(1300, 1000);
    const alone = estimate({ stats, maia: rating, timeClass: 'blitz' });
    const paired = estimate({ stats, maia: rating, timeClass: 'blitz', paired: true });
    expect(features(rating, 'white', false)!.kind).toBe('alone');
    expect(features(rating, 'white', true)!.kind).toBe('paired');
    for (const color of ['white', 'black'] as const) {
      const own = features(rating, color, false)!.values;
      const both = features(rating, color, true)!.values;
      expect(alone[color]).toBe(roundElo(predict(model.alone, own, 'blitz')));
      expect(paired[color]).toBe(roundElo(predictBlended(model.paired, both, 'blitz')));
    }
    // A stronger opponent lifts the estimate.
    const stronger = estimate({ stats, maia: maia(1300, 1700), timeClass: 'blitz', paired: true });
    expect(stronger.white!).toBeGreaterThan(paired.white!);
  });

  it('uses the player’s own moves alone when the opponent has no Maia answer', () => {
    const partial: MaiaResult = {
      curves: { white: curve(1200), black: null },
      moves: { white: 30, black: 0 },
    };
    const paired = estimate({ stats, maia: partial, timeClass: 'rapid', paired: true });
    const alone = estimate({ stats, maia: partial, timeClass: 'rapid' });
    expect(paired).toEqual(alone);
    expect(features(partial, 'white', true)!.kind).toBe('alone');
  });

  it('says nothing about a player without moves', () => {
    const none = estimate({
      stats: { white: player(80, 50, {}, 1), black: player(100, 0, {}, 0) },
      maia: null,
      timeClass: 'blitz',
    });
    expect(none.white).not.toBeNull();
    expect(none.black).toBeNull();
  });

  it('stays within the limits', () => {
    const extreme: MaiaResult = {
      curves: {
        white: MAIA_GRID.map((_, i) => -9 + i),
        black: MAIA_GRID.map((_, i) => -0.1 - 3 * i),
      },
      moves: { white: 30, black: 30 },
    };
    for (const paired of [false, true]) {
      const { white, black } = estimate({ stats, maia: extreme, timeClass: 'rapid', paired });
      for (const rating of [white!, black!]) {
        expect(rating).toBeGreaterThanOrEqual(CONFIG.elo.min);
        expect(rating).toBeLessThanOrEqual(CONFIG.elo.max);
      }
    }
  });

  it('calls a game too short when either side has too few moves', () => {
    const tooShort = (white: number, black: number) =>
      estimate({
        stats: { white: player(80, 50, {}, white), black: player(80, 50, {}, black) },
        maia: null,
        timeClass: 'blitz',
      }).tooShort;
    const { shortGameMoves } = CONFIG.elo;
    expect(tooShort(40, shortGameMoves - 1)).toBe(true);
    expect(tooShort(shortGameMoves - 1, 40)).toBe(true);
    expect(tooShort(shortGameMoves, shortGameMoves)).toBe(false);
  });

  it('treats daily and unknown games like rapid', () => {
    const simple = { base: { bullet: 1, blitz: 2, rapid: 3 }, weights: [10] };
    expect(predict(simple, [1], 'bullet')).toBe(11);
    expect(predict(simple, [1], 'blitz')).toBe(12);
    for (const time of ['rapid', 'daily', 'unknown'] as const)
      expect(predict(simple, [1], time)).toBe(13);
  });
});

describe('the two formulas', () => {
  const flat = (base: number) => ({
    base: { bullet: base, blitz: base, rapid: base },
    weights: [],
  });
  const { from, to } = CONFIG.elo.blend;
  const blended = (main: number, strong: number) =>
    predictBlended({ main: flat(main), strong: flat(strong) }, [], 'blitz');

  it('change over between the limits, by the estimate of the one for strong players', () => {
    expect(blended(1200, from - 1)).toBe(1200);
    expect(blended(1500, (from + to) / 2)).toBe((1500 + (from + to) / 2) / 2);
    expect(blended(1800, to + 100)).toBe(to + 100);
  });
});

describe('features', () => {
  it('read time controls', () => {
    expect(parseTimeControl('180+2')).toEqual({ base: 180, increment: 2 });
    expect(parseTimeControl('600')).toEqual({ base: 600, increment: 0 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect(parseTimeControl(null)).toBeNull();
  });

  it('place the rating near the top of the curve', () => {
    for (const top of [800, 1400, 2000]) {
      const mean = features(maia(top, top), 'white', false)!.values[0]! * 100;
      expect(Math.abs(mean - top)).toBeLessThan(150);
    }
  });

  it('read the clock', () => {
    // 12 moves each, a knight back and forth; White spends 1 s a move, Black 4 s.
    const clock = (seconds: number) =>
      `{[%clk 0:${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}]}`;
    const moves = Array.from({ length: 12 }, (_, i) => {
      const [white, black] = i % 2 ? ['Ng1', 'Ng8'] : ['Nf3', 'Nf6'];
      return `${i + 1}. ${white} ${clock(179 - i)} ${black} ${clock(176 - 4 * i)}`;
    });
    const timed = (timeControl: string) =>
      parsePgn(`[TimeControl "${timeControl}"]\n\n${moves.join(' ')} *`);
    const rating = maia(1200, 1200);
    const of = (color: Color, on: ParsedGame) => eloFeatures(rating, on, color, false)!.values;
    const white = of('white', timed('180'));
    // The values end with: 4 for the clock, ln(starting time), increment flag.
    expect(white.at(-2)).toBeCloseTo(Math.log(180));
    expect(white.at(-1)).toBe(0);
    expect(of('white', timed('180+2')).at(-1)).toBe(1);
    // Time per move against what the time control allows: Black spent more.
    expect(of('black', timed('180')).at(-6)!).toBeGreaterThan(white.at(-6)!);
    // A player whose clock is unknown counts as a typical one.
    expect(of('white', game).slice(-6, -2)).toEqual([...ELO_FEATURES.typicalClock]);
  });
});

describe('fitted constants', () => {
  it('have one weight per feature', () => {
    const rating = maia(1000, 1000);
    expect(model.alone.weights).toHaveLength(features(rating, 'white', false)!.values.length);
    const paired = features(rating, 'white', true)!.values.length;
    expect(model.paired.main.weights).toHaveLength(paired);
    expect(model.paired.strong.weights).toHaveLength(paired);
    expect(model.stats.weights).toHaveLength(statsFeatures(clean).length);
    // Losing more per move lowers the estimate.
    expect(model.stats.weights[0]).toBeLessThan(0);
  });
});
