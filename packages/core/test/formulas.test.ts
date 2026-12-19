import { describe, expect, it } from 'vitest';
import {
  CONFIG,
  formatScore,
  gameAccuracy,
  lichessAccuracy,
  lichessMoveAccuracy,
  moveAccuracy,
  winPercent,
  winPercentFromCp,
} from '../src';
import lichessGames from './lichess-games.json';

describe('win percentage', () => {
  it('matches the Lichess curve', () => {
    expect(winPercentFromCp(0)).toBe(50);
    expect(winPercentFromCp(100)).toBeCloseTo(59.1, 1);
    expect(winPercentFromCp(-300)).toBeCloseTo(24.89, 1);
  });
  it('caps at 1000 centipawns and treats mate as the cap', () => {
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000));
    expect(winPercent({ kind: 'mate', moves: 3, winner: 'black' }, 'black')).toBe(
      winPercentFromCp(1000),
    );
    expect(winPercent({ kind: 'mate', moves: 0, winner: 'white' }, 'black')).toBeCloseTo(2.46, 1);
  });
  it('formats scores', () => {
    expect(formatScore({ kind: 'cp', cp: 35 })).toBe('+0.35');
    expect(formatScore({ kind: 'cp', cp: -1250 })).toBe('-12.5');
    expect(formatScore({ kind: 'mate', moves: 2, winner: 'black' })).toBe('-M2');
  });
});

describe('accuracy like chess.com', () => {
  it('is 100 for a perfect move and falls with the loss', () => {
    expect(moveAccuracy(0)).toBe(100);
    const at = [0, 0.02, 0.05, 0.1, 0.2, 0.5].map(moveAccuracy);
    expect(at).toEqual([...at].sort((a, b) => b - a));
    expect(at[5]).toBeGreaterThan(0);
  });
  it('lets bad moves weigh more than an ordinary average does', () => {
    const losses = [0, 0, 0, 0.3];
    const average = losses.map(moveAccuracy).reduce((a, b) => a + b) / losses.length;
    expect(gameAccuracy(losses)!).toBeLessThan(average);
    expect(gameAccuracy([0, 0])).toBeCloseTo(100);
    expect(gameAccuracy([])).toBeNull();
  });
  it('has the fitted constants', () => {
    // A typical game: scripts/fit-accuracy.ts prints the constants behind this.
    expect(gameAccuracy([0, 0, 0.01, 0.02, 0, 0.05, 0.15, 0, 0.03, 0.3])).toBeCloseTo(53.41, 1);
  });
  it('measures losses on a flatter curve than the labels', () => {
    // Against a drop in a balanced game, going from +10 to +5 costs more than on Lichess's curve:
    // the game is still won, but chess.com charges for it.
    const drop = (from: number, to: number, slope?: number) =>
      winPercentFromCp(from, slope) - winPercentFromCp(to, slope);
    const share = (slope?: number) => drop(1000, 500, slope) / drop(100, -200, slope);
    expect(CONFIG.accuracy.slope).toBeLessThan(1);
    expect(share(CONFIG.accuracy.slope)).toBeGreaterThan(2 * share());
  });
  it('stays between 0 and 100', () => {
    expect(gameAccuracy([1, 1, 1])!).toBeGreaterThanOrEqual(0);
    expect(gameAccuracy([0, 0, 0])!).toBeLessThanOrEqual(100);
  });
});

describe('accuracy like Lichess', () => {
  it('gives 100 when nothing is lost and includes the +1 bonus', () => {
    expect(lichessMoveAccuracy(50, 50)).toBe(100);
    expect(lichessMoveAccuracy(40, 60)).toBe(100);
    expect(lichessMoveAccuracy(60, 50)).toBeCloseTo(64.58, 1);
    expect(lichessMoveAccuracy(100, 0)).toBe(0);
  });

  it.each(lichessGames)('reproduces Lichess game $id', ({ evals, accuracy }) => {
    const ours = lichessAccuracy([15, ...evals]);
    expect(Math.round(ours.white!)).toBe(accuracy.white);
    expect(Math.round(ours.black!)).toBe(accuracy.black);
  });

  it('copes with very short games', () => {
    expect(lichessAccuracy([15])).toEqual({ white: null, black: null });
    expect(lichessAccuracy([15, 20]).white).toBe(100);
    expect(lichessAccuracy([15, 20]).black).toBeNull();
  });
});
