import { describe, expect, it } from 'vitest';
import type { GameInfo } from '../storage';
import {
  colorOf,
  formatTimeControl,
  gamePath,
  matches,
  NO_FILTER,
  openingGroup,
  openingGroups,
  outcomeFor,
  playerPath,
} from './games';

const game = (change: Partial<GameInfo> = {}) =>
  ({
    source: 'chesscom',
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
    ['Ruy Lopez: Berlin Defense', 'Ruy Lopez'],
    ['Sicilian Defense: Closed', 'Sicilian Defense'],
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

describe('the row of a game', () => {
  it('knows the player whatever the capitals', () => {
    expect([' ME', 'YOU', 'else'].map((name) => colorOf(game(), name))).toEqual([
      'white',
      'black',
      null,
    ]);
  });

  it.each([
    ['1-0', 'win', 'loss'],
    ['0-1', 'loss', 'win'],
    ['1/2-1/2', 'draw', 'draw'],
    ['*', 'unknown', 'unknown'],
  ] as const)('%s is a %s for White', (result, white, black) => {
    expect(outcomeFor(game({ result }), 'white')).toBe(white);
    expect(outcomeFor(game({ result }), 'black')).toBe(black);
  });

  it.each([
    ['300', '5 min'],
    ['180+2', '3+2'],
    ['30', '30s'],
    ['1/86400', '1 day'],
    ['1/259200', '3 days'],
    [null, ''],
  ])('%s reads %s', (raw, shown) => expect(formatTimeControl(raw)).toBe(shown));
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

describe('the pages of players', () => {
  it("leads to the player's games, and for the user to the start page", () => {
    expect(playerPath('Some_One', 'me')).toBe('/player/Some_One');
    expect(playerPath('ME', ' me ')).toBe('/');
    expect(playerPath('lichess:Some_One', 'some_one')).toBe('/player/lichess/Some_One');
    expect(playerPath('lichess:ME', 'lichess:me')).toBe('/');
  });

  it("keeps whose page a game was opened from, except the user's own", () => {
    expect(gamePath('1', 'Some_One', 'me')).toBe('/game/1?player=Some_One');
    expect(gamePath('1', 'Me', 'me')).toBe('/game/1');
  });
});
