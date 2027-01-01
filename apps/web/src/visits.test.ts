import { describe, expect, it } from 'vitest';
import { pageKind } from './visits';

const SITE = 'https://xadrez-review.vercel.app';

describe('pageKind', () => {
  it('never has the name of a player or a game', () => {
    expect(pageKind(`${SITE}/player/Some_One`)).toBe(`${SITE}/player`);
    expect(pageKind(`${SITE}/player/lichess/Some_One`)).toBe(`${SITE}/player`);
    expect(pageKind(`${SITE}/game/123?player=Some_One&ply=4#x`)).toBe(`${SITE}/game`);
    expect(pageKind(`${SITE}/?player=Some_One`)).toBe(`${SITE}/`);
    expect(pageKind(`${SITE}/Some_One`)).toBe(`${SITE}/`);
  });
});
