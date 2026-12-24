import { describe, expect, it } from 'vitest';
import { lineMoves, parsePgn } from '@chess-review/core';
import { openLine, playMove, START, toGame, toStep, viewOf, type Place } from './place';

const game = parsePgn('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *');
/** The moves of a line that starts after `ply` moves of the game. */
const from = (ply: number, uci: string) =>
  lineMoves(viewOf(game, toGame(game, START, ply)).fen, uci.split(' '), ply + 1);
const at = (ply: number) => toGame(game, START, ply);
const show = (place: Place, uci: string, step = 1, keep = true) =>
  openLine(game, place, from(place.ply, uci), step, keep);
const play = (place: Place, uci: string, keep = true) =>
  uci.split(' ').reduce((now, move) => playMove(game, now, move, keep), place);

/** A place in short: the moves on the board since the line's start | what lies ahead. */
const text = (place: Place) => {
  const { side } = viewOf(game, place);
  if (!side) return `game ${place.ply}`;
  const san = side.moves.map((move) => move.san);
  return `${side.start}: ${san.slice(0, side.at).join(' ')} | ${san.slice(side.at).join(' ')}`;
};
const tries = (place: Place) =>
  viewOf(game, place).tries.map((line) => line.map((move) => move.san).join(' '));

describe('showing a line', () => {
  it('opens at its first move, or at the one clicked', () => {
    expect(text(show(at(2), 'd2d4 e5d4 d1d4'))).toBe('2: d4 | exd4 Qxd4');
    expect(text(show(at(2), 'd2d4 e5d4 d1d4', 3))).toBe('2: d4 exd4 Qxd4 | ');
  });

  it('starts at its first move, also before the place to return to', () => {
    const better = openLine(game, at(3), from(2, 'd2d4 e5d4'), 1, true);
    expect(text(better)).toBe('2: d4 | exd4');
    expect(text(toGame(game, better, better.ply))).toBe('game 3');
    expect(viewOf(game, better).shown?.moveNumber).toBe(2);
  });

  it('goes on from the position on the board', () => {
    const line = toStep(game, show(at(2), 'd2d4 e5d4 d1d4'), 2);
    const { fen } = viewOf(game, line);
    const pv = lineMoves(fen, ['f1c4', 'g8f6', 'e4e5'], 5);
    const next = openLine(game, line, pv, 2, true);
    expect(text(next)).toBe('2: d4 exd4 Bc4 Nf6 | e5');
    expect(tries(next)).toEqual(['d4 exd4 Qxd4', 'd4 exd4 Bc4 Nf6 e5']);
  });

  it('adds nothing the second time', () => {
    const once = show(at(2), 'd2d4 e5d4');
    const again = show(toGame(game, once, 2), 'd2d4 e5d4');
    expect(again).toEqual(once);
    expect(tries(show(again, 'd2d4'))).toEqual(['d4 exd4']);
    expect(tries(show(again, 'd2d4 e5d4 d1d4'))).toEqual(['d4 exd4 Qxd4']);
  });

  it('ignores a line without moves', () => {
    expect(openLine(game, at(2), [], 1, true)).toEqual(at(2));
  });
});

describe('playing a move', () => {
  it('goes on in the game when it is the next move there', () => {
    expect(text(play(at(2), 'g1f3'))).toBe('game 3');
    const start = toStep(game, show(at(2), 'd2d4 e5d4'), 0);
    expect(text(play(start, 'g1f3'))).toBe('game 3');
  });

  it('leaves the game otherwise, also at its end', () => {
    expect(text(play(at(2), 'd2d4'))).toBe('2: d4 | ');
    expect(play(at(2), 'd2d4').ply).toBe(2);
    expect(text(play(at(6), 'c2c3 g8f6'))).toBe('6: c3 Nf6 | ');
  });

  it('stays in a line when the game has the same move from another position', () => {
    expect(text(play(at(2), 'b1c3 b8c6'))).toBe('2: Nc3 Nc6 | ');
  });

  it.each([true, false])('follows the moves that are already there (keep: %s)', (keep) => {
    const line = show(at(2), 'd2d4 e5d4 d1d4', 1, keep);
    expect(text(play(line, 'e5d4', keep))).toBe('2: d4 exd4 | Qxd4');
    expect(tries(play(line, 'e5d4', keep))).toEqual(['d4 exd4 Qxd4']);
  });

  it.each([true, false])('makes the open line longer at its end (keep: %s)', (keep) => {
    const line = play(at(2), 'd2d4 e5d4 d1d4', keep);
    expect(text(line)).toBe('2: d4 exd4 Qxd4 | ');
    expect(tries(line)).toEqual(['d4 exd4 Qxd4']);
  });

  it('keeps the earlier try, or replaces what lay ahead', () => {
    const line = show(at(2), 'd2d4 e5d4 d1d4', 2);
    const kept = play(line, 'g1f3');
    expect(text(kept)).toBe('2: d4 exd4 Nf3 | ');
    expect(tries(kept)).toEqual(['d4 exd4 Qxd4', 'd4 exd4 Nf3']);
    const replaced = play(line, 'g1f3', false);
    expect(text(replaced)).toBe('2: d4 exd4 Nf3 | ');
    expect(tries(replaced)).toEqual(['d4 exd4 Nf3']);
  });

  it('stays in the open line when two lines go on with that move', () => {
    const two = play(show(at(2), 'd2d4 e5d4 d1d4', 2), 'g1f3');
    expect(text(play(toStep(game, two, 1), 'e5d4'))).toBe('2: d4 exd4 | Nf3');
  });

  it('keeps the order of the tries when an earlier one gets longer', () => {
    const two = play(play(at(2), 'd2d4'), 'e5d4');
    const other = play(toStep(game, two, 0), 'b1c3');
    const first = play(toStep(game, other, 0), 'd2d4 e5d4 d1d4');
    expect(tries(first)).toEqual(['d4 exd4 Qxd4', 'Nc3']);
  });

  it('ignores illegal moves, and all moves after mate or stalemate', () => {
    expect(playMove(game, at(2), 'e1e3', true)).toEqual(at(2));
    const mate = parsePgn('1. f3 e5 2. g4 Qh4# *');
    const end = toGame(mate, START, 4);
    expect(playMove(mate, end, 'e1f2', true)).toEqual(end);
    const stale = parsePgn('[SetUp "1"]\n[FEN "k7/8/8/2Q5/8/8/8/K7 w - - 0 1"]\n\n1. Qb6 *');
    const stuck = toGame(stale, START, 1);
    expect(playMove(stale, stuck, 'a8b8', true)).toEqual(stuck);
  });
});

describe('stepping', () => {
  const line = show(at(3), 'g8f6 f3e5 d7d6');

  it('stops at the end of the line and never runs on into the game', () => {
    const end = toStep(game, line, Infinity);
    expect(text(end)).toBe('3: Nf6 Nxe5 d6 | ');
    expect(viewOf(game, end).canNext).toBe(false);
    expect(toStep(game, end, end.at + 1)).toEqual(end);
    expect(text(toStep(game, end, end.at - 1))).toBe('3: Nf6 Nxe5 | d6');
  });

  it('goes to the start of the line, and from there back into the game', () => {
    const start = toStep(game, line, 0);
    expect(text(start)).toBe('3:  | Nf6 Nxe5 d6');
    expect(viewOf(game, start)).toMatchObject({
      fen: game.moves[2]!.fenAfter,
      shown: game.moves[2],
      canPrevious: true,
    });
    expect(text(toStep(game, start, -1))).toBe('game 2');
  });

  it('leaves a line at the very start of the game too', () => {
    const start = toStep(game, show(at(0), 'd2d4'), 0);
    expect(viewOf(game, start)).toMatchObject({ canPrevious: true, fen: game.initialFen });
    expect(text(toStep(game, start, -1))).toBe('game 0');
    expect(viewOf(game, at(0))).toMatchObject({ canPrevious: false, shown: null });
  });

  it('stays inside the game', () => {
    expect(text(toStep(game, at(6), 7))).toBe('game 6');
    expect(viewOf(game, at(6)).canNext).toBe(false);
    expect(text(toStep(game, at(0), -1))).toBe('game 0');
  });
});

describe('back in the game', () => {
  it('finds the earlier tries again from the same position only', () => {
    const line = play(at(2), 'd2d4 e5d4');
    const back = toGame(game, line, line.ply);
    expect(viewOf(game, back)).toMatchObject({ side: null, tries: [] });
    expect(tries(play(back, 'b1c3'))).toEqual(['d4 exd4', 'Nc3']);
    expect(text(play(back, 'd2d4'))).toBe('2: d4 | exd4');
    expect(tries(play(back, 'b1c3', false))).toEqual(['Nc3']);
    const elsewhere = play(toGame(game, line, 3), 'g8f6');
    expect(tries(elsewhere)).toEqual(['Nf6']);
    expect(tries(play(toGame(game, elsewhere, 2), 'b1c3'))).toEqual(['d4 exd4', 'Nc3']);
  });
});

it('gives the engine the whole way to the position', () => {
  const { path, fen } = viewOf(game, play(at(2), 'd2d4 e5d4'));
  expect(path).toEqual({ start: game.initialFen, moves: ['e2e4', 'e7e5', 'd2d4', 'e5d4'] });
  expect(lineMoves(path.start, path.moves, 1).at(-1)!.fenAfter).toBe(fen);
});
