import type { Classification, GameReview, ParsedGame } from '@chess-review/core';
import { playMove, toGame, type Place } from './place';
import type { OnBoard } from './useReview';

/** Looking for something better than a move of the game. */
export interface Retry {
  /** The move of the game that is tried again. */
  ply: number;
  /** How much of the best move was asked for: nothing, where its piece stands, or all of it. */
  hints: number;
}

/** `failed`: the engine broke down before it could judge the try. */
type RetryStatus = 'looking' | 'checking' | 'failed' | 'wrong' | 'solved';

const WORTH_RETRYING = new Set<Classification>(['inaccuracy', 'mistake', 'miss', 'blunder']);
const SOLVED = new Set<Classification>(['brilliant', 'great', 'best', 'excellent', 'book']);

/** Puts the position before a move of the game on the board. The hints stay when it is the same move again. */
export const startRetry = (game: ParsedGame, place: Place, ply: number): Place => ({
  ...toGame(game, place, ply - 1),
  retry: place.retry?.ply === ply ? place.retry : { ply, hints: 0 },
});

/** Whether the user still has to move. Their try is a line off the game, or its move once more. */
const isLooking = ({ line, ply }: Place, retry: Retry) => !line && ply === retry.ply - 1;

/** Whether the move on the board, with this label, can be tried again. */
export const canRetry = (place: Place, type: Classification | undefined) =>
  type !== undefined &&
  WORTH_RETRYING.has(type) &&
  !place.line &&
  !(place.retry && isLooking(place, place.retry));

/** Plays the user's own move. While they look for a better one it is their try; any other ends the retry. */
export function playTry(game: ParsedGame, place: Place, uci: string): Place {
  const { retry } = place;
  if (!retry || !isLooking(place, retry)) return playMove(game, { ...place, retry: null }, uci);
  const next = playMove(game, place, uci);
  // From a try, as from Best, the way back leads to the move of the game.
  return next.line ? { ...next, ply: retry.ply } : next;
}

/** Any move around. It ends a retry, unless it goes nowhere: that would show the answer. */
export function moveAround(place: Place, to: (place: Place) => Place): Place {
  const next = to({ ...place, retry: null });
  // The same line can be another array.
  const spot = ({ line, at, ply }: Place) => [ply, at, line?.map(({ uci }) => uci)].join();
  return spot(next) === spot(place) ? place : next;
}

/** Gives up, or is done: the game's own move is on the board again. */
export const leaveRetry = (game: ParsedGame, place: Place): Place => ({
  ...toGame(game, place, place.retry?.ply ?? place.ply),
  retry: null,
});

/** How the try went. The engine's own move needs no waiting; any other is judged like every line. */
function statusOf(
  place: Place,
  retry: Retry,
  best: string | undefined,
  type: Classification | undefined,
  failed: boolean,
): RetryStatus {
  if (isLooking(place, retry)) return 'looking';
  if (!place.line) return 'wrong';
  if (place.line[0]!.uci === best) return 'solved';
  if (!type) return failed ? 'failed' : 'checking';
  return SOLVED.has(type) ? 'solved' : 'wrong';
}

/**
 * The retry on the board, or null. Until it is solved, `on` has nothing that gives the answer away:
 * at most the label of the try, and always the score after the game's move. `failed`: the engine
 * will not find that label.
 */
export function retryView({ evals }: GameReview, place: Place, on: OnBoard, failed = false) {
  const { retry } = place;
  if (!retry) return null;
  const best = evals[retry.ply - 1]!.lines[0].pv[0];
  const status = statusOf(place, retry, best, on.review?.classification, failed);
  const { score } = evals[retry.ply]!.lines[0];
  // Before the try the board has the opponent's move, and its verdict can say what to play.
  const review = status === 'wrong' ? on.review : null;
  return {
    ply: retry.ply,
    status,
    /** The square of the piece to move, then the whole move (UCI). Empty until they ask. */
    hint: status === 'looking' ? (best ?? '').slice(0, 2 * retry.hints) : '',
    on:
      status === 'solved'
        ? on
        : {
            ...on,
            score,
            review: review && { ...review, best: null, lines: [], explanation: '', unnamed: '' },
          },
  };
}
export type RetryView = NonNullable<ReturnType<typeof retryView>>;
