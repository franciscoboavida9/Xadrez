import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  ELO_FEATURES,
  MAIA_GRID,
  eloFeatures,
  estimateElo,
  gameElo,
  needsMaia,
  parsePgn,
  parseTimeControl,
  predict,
  roundElo,
  statsFeatures,
  type ByColor,
  type Color,
  type MaiaResult,
  type ParsedGame,
  type PlayerStats,
} from '../src';
import model from '../src/elo/model.json';

/** What the Elo looks at: accuracy and win chance, and the average loss when nobody has a rating. */
const player = (accuracy: number, winChance = 50, moves = 40) =>
  ({ accuracy, winChance, moves, acpl: 200 - 2 * accuracy }) as PlayerStats;
const clean = player(90);
const sloppy = player(55);
const stats = { white: clean, black: sloppy };

/** A curve with its top at the given rating, shaped like the ones of real games. */
const curve = (top: number) => MAIA_GRID.map((elo) => -2 - 0.3 * ((elo - top) / 1000) ** 2);
const maia = (white: number, black: number): MaiaResult => ({
  curves: { white: curve(white), black: curve(black) },
  moves: { white: 30, black: 30 },
});

/** A game without clock readings: only the clock features look at the moves. */
const game = parsePgn('[TimeControl "180+2"]\n\n1. e4 e5 2. Nf3 Nc6 *');
const rated = (white: number | null, black: number | null): ParsedGame => ({
  ...game,
  white: { ...game.white, rating: white },
  black: { ...game.black, rating: black },
});
const estimate = (on: ParsedGame, by: ByColor<PlayerStats> = stats, rating?: MaiaResult) =>
  estimateElo({ stats: by, maia: rating ?? null, game: on });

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
    [3000, 3000],
    [3051, 3000],
  ])('shows %d as %d', (rating, shown) => {
    expect(roundElo(rating)).toBe(shown);
  });

  it('has limits that are multiples of the step themselves', () => {
    expect(CONFIG.elo.step).toBe(50);
    expect(CONFIG.elo.min % CONFIG.elo.step).toBe(0);
    expect(CONFIG.elo.max % CONFIG.elo.step).toBe(0);
  });
});

describe('the Elo of one game', () => {
  it('never falls when the accuracy or the rating is higher', () => {
    for (const winChance of [20, 50, 80])
      for (let rating = 100; rating <= 3200; rating += 100)
        for (let accuracy = 0; accuracy < 100; accuracy += 5) {
          const elo = gameElo(rating, player(accuracy, winChance));
          expect(gameElo(rating, player(accuracy + 5, winChance))).toBeGreaterThanOrEqual(elo);
          expect(gameElo(rating + 100, player(accuracy, winChance))).toBeGreaterThan(elo);
        }
  });

  it('is above the rating after a good game and below it after a bad one', () => {
    for (const rating of [600, 1300, 2000]) {
      expect(gameElo(rating, player(95))).toBeGreaterThan(rating + 400);
      expect(gameElo(rating, player(45))).toBeLessThan(rating - 300);
    }
  });

  it('counts accuracy for less in a lost position, and for no more in a won one', () => {
    const elo = (winChance: number) => gameElo(1300, player(80, winChance));
    expect(elo(20)).toBeLessThan(elo(50));
    expect(elo(90)).toBe(elo(50));
  });

  // Two games of December 2026 as the app measures them in Deep. chess.com said 2000, 550 and 500.
  it.each([
    [1300, 97.7, 78, 1950],
    [1264, 59.6, 62, 800],
    [1256, 47.6, 31, 600],
  ])('of a %d player with %d%% accuracy', (rating, accuracy, winChance, shown) => {
    expect(roundElo(gameElo(rating, player(accuracy, winChance)))).toBe(shown);
  });
});

describe('Elo estimate', () => {
  it('starts from the rating of each player', () => {
    const { white, black } = estimate(rated(1500, 1400));
    expect(white).toBe(roundElo(gameElo(1500, clean)));
    expect(black).toBe(roundElo(gameElo(1400, sloppy)));
  });

  it('starts from the rating of the opponent when a player has none', () => {
    for (const none of [null, 0]) {
      expect(estimate(rated(1500, none))).toEqual(estimate(rated(1500, 1500)));
      expect(estimate(rated(none, 900))).toEqual(estimate(rated(900, 900)));
    }
  });

  it('needs Maia only when nobody has a rating', () => {
    expect(needsMaia(rated(null, null))).toBe(true);
    expect(needsMaia(rated(0, null))).toBe(true);
    expect(needsMaia(rated(1500, null))).toBe(false);
    expect(needsMaia(rated(null, 1500))).toBe(false);
    const known = rated(1500, 1400);
    expect(estimate(known, stats, maia(800, 2000))).toEqual(estimate(known));
  });

  it('starts from what Maia makes of the moves when nobody has a rating', () => {
    const at = (top: number) => estimate(game, stats, maia(top, 1200));
    expect(at(800).white!).toBeLessThan(at(1400).white!);
    expect(at(1400).white!).toBeLessThan(at(2000).white!);
    expect(at(800).black).toBe(at(2000).black);
    const usual = predict(model.maia, eloFeatures(maia(1400, 1200), game, 'white')!, 'blitz');
    expect(at(1400).white).toBe(roundElo(gameElo(usual, clean)));
  });

  it('falls back to the engine numbers for a player Maia says nothing about', () => {
    const partial: MaiaResult = {
      curves: { white: null, black: curve(1200) },
      moves: { white: 0, black: 30 },
    };
    const fallback = estimate(game);
    expect(eloFeatures(partial, game, 'white')).toBeNull();
    expect(estimate(game, stats, partial).white).toBe(fallback.white);
    const usual = predict(model.stats, statsFeatures(clean), 'blitz');
    expect(fallback.white).toBe(roundElo(gameElo(usual, clean)));
    expect(fallback.white!).toBeGreaterThan(fallback.black!);
  });

  it('says nothing about a player without moves', () => {
    const none = estimate(rated(1500, 1500), {
      white: player(50, 50, 1),
      black: player(100, 50, 0),
    });
    expect(none.white).not.toBeNull();
    expect(none.black).toBeNull();
  });

  it('stays within the limits', () => {
    const { min, max } = CONFIG.elo;
    expect(estimate(rated(150, 3300), { white: player(20, 5), black: player(100, 90) })).toEqual({
      white: min,
      black: max,
      tooShort: false,
    });
  });

  it('calls a game too short when either side has too few moves', () => {
    const tooShort = (white: number, black: number) =>
      estimate(rated(1000, 1000), { white: player(80, 50, white), black: player(80, 50, black) })
        .tooShort;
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

describe('features', () => {
  it('read time controls', () => {
    expect(parseTimeControl('180+2')).toEqual({ base: 180, increment: 2 });
    expect(parseTimeControl('600')).toEqual({ base: 600, increment: 0 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect(parseTimeControl(null)).toBeNull();
  });

  it('place the rating near the top of the curve', () => {
    for (const top of [800, 1400, 2000]) {
      const mean = eloFeatures(maia(top, top), game, 'white')![0]! * 100;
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
    const of = (color: Color, on: ParsedGame) => eloFeatures(rating, on, color)!;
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
    expect(model.maia.weights).toHaveLength(eloFeatures(maia(1000, 1000), game, 'white')!.length);
    expect(model.stats.weights).toHaveLength(statsFeatures(clean).length);
    // Losing more per move lowers the estimate.
    expect(model.stats.weights[0]).toBeLessThan(0);
  });
});
