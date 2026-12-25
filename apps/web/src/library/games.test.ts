import { describe, expect, it } from 'vitest';
import type { GameInfo } from '../storage';
import { matches, NO_FILTER, openingGroup, openingGroups } from './games';

const game = (change: Partial<GameInfo> = {}) =>
  ({
    white: { name: 'Me', rating: 900 },
    black: { name: 'You', rating: 910 },
    timeClass: 'blitz',
    opening: 'Caro Kann Defense Exchange Variation',
    ...change,
  }) as GameInfo;

describe('openingGroup', () => {
  it.each([
    ['Caro Kann Defense Exchange Variation', 'Caro Kann Defense'],
    ['Queens Gambit Declined Chigorin Defense', 'Queens Gambit'],
    ['Italian Game Two Knights Modern Bishops Opening', 'Italian Game'],
    ['Kings Indian Attack Yugoslav Variation', 'Kings Indian Attack'],
    ['Van t Kruijs Opening', 'Van t Kruijs Opening'],
    ['Something Else', 'Something Else'],
    ['Undefined', null],
    [null, null],
  ])('%s is a %s', (name, group) => expect(openingGroup(name)).toBe(group));

  it('lists each group that occurs once, by name', () => {
    const names = ['Slav Defense', 'Undefined', 'Italian Game', 'Slav Defense Modern Line', null];
    expect(openingGroups(names.map((opening) => game({ opening })))).toEqual([
      'Italian Game',
      'Slav Defense',
    ]);
  });
});

describe('matches', () => {
  it('shows every game without a filter', () => {
    expect(matches(game({ opening: null, timeClass: 'unknown' }), NO_FILTER, 'me')).toBe(true);
  });

  it('needs every part of the filter', () => {
    const filter = { speed: 'blitz', color: 'white', opening: 'Caro Kann Defense' } as const;
    expect(matches(game(), filter, ' ME ')).toBe(true);
    expect(matches(game(), filter, 'you')).toBe(false);
    expect(matches(game({ timeClass: 'rapid' }), filter, 'me')).toBe(false);
    expect(matches(game({ opening: 'Slav Defense' }), filter, 'me')).toBe(false);
    expect(matches(game({ opening: null }), filter, 'me')).toBe(false);
  });
});
