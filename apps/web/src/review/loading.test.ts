import { parsePgn } from '@chess-review/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { Loading } from './Loading';
import type { ReviewController } from './useReview';

const game = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 *');

/** What is on screen with `known` positions looked at and `percent` of the real searches done. */
function shown(known: number, percent: number, done = false) {
  const ctl = {
    game,
    last: 10,
    orientation: 'white',
    review: { evals: Array(known) },
    analysis: { done, percent },
  } as unknown as ReviewController;
  const html = renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(Loading, { ctl })),
  );
  const fen = /data-fen="([^"]+)"/.exec(html)![1];
  const ply = game.moves.findIndex((move) => move.fenAfter === fen) + 1;
  return [Number(/aria-valuenow="(\d+)"/.exec(html)![1]), ply];
}

it('fills the bar and runs through the game with the analysis', () => {
  expect(shown(0, 0)).toEqual([0, 0]);
  // The first look already moves it.
  expect(shown(11, 0)).toEqual([10, 1]);
  expect(shown(11, 50)).toEqual([55, 6]);
  // Never full before the summary is there.
  expect(shown(11, 99)).toEqual([99, 10]);
  expect(shown(11, 100, true)).toEqual([100, 10]);
});
