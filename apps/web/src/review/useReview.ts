import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  describeMove,
  otherColor,
  winPercent,
  type Color,
  type EloEstimate,
  type GameReview,
  type MoveDetails,
  type MoveReview,
  type OpeningBook,
  type ParsedGame,
  type ParsedMove,
  type Score,
} from '@chess-review/core';
import { playerIn } from '../library/sites';
import type { GameRecord } from '../storage';
import { CLASS_LABEL } from './classes';
import { openLine, showLine, START, toGame, toStep, viewOf, type Place } from './place';
import { canRetry, leaveRetry, moveAround, playTry, startRetry } from './retry';

export interface ReviewData {
  record: GameRecord;
  game: ParsedGame;
  book: OpeningBook;
  /** While the analysis runs this can still change, and at first covers only a part of the game. */
  review: GameReview;
  /** Null until the analysis is done, and while the rating model is still busy after it. */
  elo: EloEstimate | null;
  /** The colour of the player it is seen from, or null if they were not part of it. */
  me: Color | null;
  /** The same if that is the user, and null in the games of others. */
  you: Color | null;
  analysis: {
    done: boolean;
    /** Every move has a label, though a closer look may still change it. */
    whole: boolean;
    /** 0-100 */
    percent: number;
  };
}

const AUTOPLAY_MS = 1100;

const stepOf = (place: Place) => (place.line ? place.at : place.ply);

/**
 * Everything the review needs: where we are in the game or in a side line, and how to move around.
 * It starts with the summary, or `from` a move of the game. The review is a step of its own in the
 * browser's history, so back leads to the summary.
 */
export function useReview(data: ReviewData, from: number | null) {
  const { record, game, review, me } = data;
  const last = game.moves.length;
  const { pathname, search, state } = useLocation();
  /** The review has the move it starts at in the browser's history, the summary has nothing. */
  const start = typeof state === 'number' ? state : null;
  const navigate = useNavigate();
  const screen = from || start !== null ? 'review' : 'summary';
  const [reached, setPlace] = useState(() => toGame(game, START, start ?? from ?? 1));
  /** Opened at the summary, and then forward to a review that was left at a move. */
  const [opened, setOpened] = useState(start !== null);
  if (start !== null && !opened) {
    setOpened(true);
    if (start !== 1) setPlace(toGame(game, START, start));
  }
  const place = screen === 'review' ? reached : START;
  /** A second tap comes before the screen has changed, and would go one step too far. */
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
  }, [screen]);
  const once = useCallback((go: () => unknown) => {
    if (leaving.current) return;
    leaving.current = true;
    go();
  }, []);
  const [flipped, setFlipped] = useState(false);
  /** The step where autoplay stops: none ahead while it is off. */
  const [playTo, setPlayTo] = useState(0);
  const { ply } = place;
  const view = useMemo(() => viewOf(game, place), [game, place]);
  const { canNext } = view;

  /** Any change made by the user: also stops autoplay, unless it starts it. */
  const change = useCallback((to: (place: Place) => Place, playTo = 0) => {
    setPlayTo(playTo);
    setPlace(to);
  }, []);
  const act = useCallback(
    (to: (place: Place) => Place, playTo = 0) => change((place) => moveAround(place, to), playTo),
    [change],
  );
  const actions = useMemo(() => {
    const step = (target: (now: number) => number) => () =>
      act((place) => toStep(game, place, target(stepOf(place))));
    return {
      /** To a position of the game, out of any line. */
      jump: (target: number) => act((place) => toGame(game, place, target)),
      first: step(() => 0),
      previous: step((now) => now - 1),
      next: step((now) => now + 1),
      end: step(() => Infinity),
      back: () => change((place) => leaveRetry(game, place)),
      play: (uci: string) => change((place) => playTry(game, place, uci)),
      /** The position before a move of the game, to look for a better one; again after a try. */
      retryMove: (ply: number) => change((place) => startRetry(game, place, ply)),
      hint: () =>
        change((place) => ({
          ...place,
          retry: place.retry && { ...place.retry, hints: place.retry.hints + 1 },
        })),
      /** Opens a line that hangs from the game or the open line, with `at` of its moves on the board. */
      showLine: (line: ParsedMove[], at: number, autoplay = false) =>
        act((place) => showLine(place, line, at), autoplay ? line.length : 0),
      /** Goes on from the position on the board with moves of the engine. */
      follow: (moves: ParsedMove[], at: number) => act((place) => openLine(game, place, moves, at)),
    };
  }, [act, change, game]);
  const flip = useCallback(() => setFlipped((value) => !value), []);
  const isPlaying = screen === 'review' && canNext && stepOf(place) < playTo;
  const togglePlay = () =>
    change(
      (place) => ({ ...(canNext ? place : toStep(game, place, 0)), retry: null }),
      isPlaying ? 0 : Infinity,
    );
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(
      () => setPlace((place) => toStep(game, place, stepOf(place) + 1)),
      AUTOPLAY_MS,
    );
    return () => clearTimeout(timer);
  }, [isPlaying, place, game]);

  const openReview = useCallback(
    (ply: number) =>
      once(() => {
        // Also out of a retry that was left with the browser's back.
        change((place) => ({ ...toGame(game, place, ply), retry: null }));
        // With whose side it is seen from. `?ply=` is never here: it has no summary.
        return navigate(pathname + search, { state: 1 });
      }),
    [change, game, once, navigate, pathname, search],
  );
  /** Before another page: coming back then leads to the same move. */
  const keepMove = () => {
    if (screen === 'review') void navigate(pathname + search, { replace: true, state: ply });
  };
  const startReview = () => openReview(1);
  const showSummary = () => once(() => navigate(-1));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowLeft: actions.previous,
        ArrowRight: actions.next,
        ArrowUp: actions.first,
        ArrowDown: actions.end,
        f: flip,
        F: flip,
        Escape: actions.back,
      };
      const action = keys[event.key];
      if (!action) return;
      event.preventDefault();
      if (screen === 'summary' && event.key.startsWith('Arrow')) openReview(0);
      // After the event: React draws every key at once otherwise, and the board sets its state again after
      // each drawing. With keys coming faster than that settles, React takes it for an endless loop.
      setTimeout(() => {
        action();
      });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [actions, flip, screen, openReview]);

  /** The game's move at `ply`; its review is null until the analysis gets there. */
  const current = useMemo((): {
    move: ParsedMove;
    review: (MoveReview & MoveDetails) | null;
  } | null => {
    const move = game.moves[ply - 1];
    if (!move) return null;
    const verdict = review.moves[ply - 1];
    return { move, review: verdict ? { ...verdict, ...describeMove(game, review, ply) } : null };
  }, [game, review, ply]);

  const base: Color = me ?? 'white';
  /** The game's score at `ply`, or the latest known one while that is still to come. */
  const score: Score = (review.evals[ply] ?? review.evals.at(-1))?.lines[0].score ?? {
    kind: 'cp',
    cp: 0,
  };
  return {
    ...data,
    ...view,
    ...actions,
    /** My colour, or White when I did not play: the side shown on the left of the summary. */
    left: base,
    right: otherColor(base),
    /** Who a site may know a picture and country of. */
    players: { white: playerIn(record, 'white'), black: playerIn(record, 'black') },
    /** Whether the names lead to the players' games: in a pasted game they can be anybody's. */
    linked: record.source !== 'pgn',
    keepMove,
    screen,
    startReview,
    /** Null when the game was opened at a move: then the way back is where the user came from. */
    showSummary: from ? null : showSummary,
    ply,
    last,
    place,
    /** Not before the analysis is done: the best move can still change. */
    canRetry: data.analysis.done && canRetry(place, review.moves[ply - 1]?.classification),
    playing: isPlaying,
    togglePlay,
    orientation: flipped ? otherColor(base) : base,
    flip,
    current,
    score,
  };
}
export type ReviewController = ReturnType<typeof useReview>;

/** Who a score is good for, for its colour. */
export const aheadIn = (score: Score): Color =>
  score.kind === 'mate' ? score.winner : score.cp < 0 ? 'black' : 'white';

/** White's share of the eval bar and graph, 0-100: the win chance, and all or nothing for a mate. */
export function whiteShare(score: Score): number {
  if (score.kind === 'mate') return score.winner === 'white' ? 100 : 0;
  return winPercent(score, 'white');
}

/** A move with its number: "13. Bb4" or "13… Nxe4". */
export const numbered = (move: Pick<ParsedMove, 'moveNumber' | 'color' | 'san'>) =>
  `${move.moveNumber}${move.color === 'white' ? '.' : '…'} ${move.san}`;

/** The move that led to the position on the board, in the game or in a line, and its verdict. */
export interface OnBoard {
  move: ParsedMove | null;
  /** Null while it is still to come. */
  review: (MoveReview & MoveDetails) | null;
  score: Score;
}

/** One-line verdict for the feedback card, e.g. "cxb5 is best". */
export function headline({ move, review }: OnBoard): string {
  if (!move) return 'Starting position';
  if (!review) return 'Analysing this move…';
  switch (review.classification) {
    case 'brilliant':
      return `${move.san} is brilliant`;
    case 'great':
      return `${move.san} is a great move`;
    case 'best':
      return `${move.san} is best`;
    case 'excellent':
      return `${move.san} is excellent`;
    case 'good':
      return `${move.san} is good`;
    case 'book':
      return `${move.san} is a book move`;
    case 'forced':
      return `${move.san} is forced`;
    case 'inaccuracy':
      return `${move.san} is an inaccuracy`;
    default:
      return `${move.san} is a ${CLASS_LABEL[review.classification].toLowerCase()}`;
  }
}
