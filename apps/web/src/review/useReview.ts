import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  describeMove,
  otherColor,
  winPercent,
  type Color,
  type EloEstimate,
  type GameReview,
  type MoveDetails,
  type MoveReview,
  type ParsedGame,
  type ParsedMove,
  type Score,
} from '@chess-review/core';
import type { GameRecord } from '../storage';
import { CLASS_LABEL } from './classes';
import { openLine, playMove, START, toGame, toStep, viewOf, type Place } from './place';

export interface ReviewData {
  record: GameRecord;
  game: ParsedGame;
  /** While the analysis runs this can still change, and at first covers only a part of the game. */
  review: GameReview;
  /** Null until the analysis is done, and while the rating model is still busy after it. */
  elo: EloEstimate | null;
  /** The colour I played, or null for games I was not part of. */
  me: Color | null;
  analysis: {
    done: boolean;
    /** Every move has a label, though a closer look may still change it. */
    whole: boolean;
    /** 0-100 */
    percent: number;
  };
}

const AUTOPLAY_MS = 1100;
/** Whether an earlier try stays when another move is played from the same position. */
const KEEP_TRIES = true;

const stepOf = (place: Place) => (place.line ? place.at : place.ply);

/**
 * Everything the review needs: where we are in the game or in a side line, and how to move around.
 */
export function useReview(data: ReviewData) {
  const { record, game, review, me } = data;
  const last = game.moves.length;
  const [screen, setScreen] = useState<'summary' | 'review'>('summary');
  const [place, setPlace] = useState(START);
  const [flipped, setFlipped] = useState(false);
  const [playing, setPlaying] = useState(false);
  const { ply } = place;
  const view = useMemo(() => viewOf(game, place), [game, place]);
  const { canNext } = view;

  /** Any move around made by the user: also stops autoplay, unless it starts it. */
  const act = useCallback((change: (place: Place) => Place, autoplay = false) => {
    setPlaying(autoplay);
    setPlace(change);
  }, []);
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
      back: () => act((place) => toGame(game, place, place.ply)),
      play: (uci: string) => act((place) => playMove(game, place, uci, KEEP_TRIES)),
      /** Opens a line that starts at its first move's ply, with `at` of its moves on the board. */
      showLine: (moves: ParsedMove[], at = 1, autoplay = false) =>
        act((place) => openLine(game, place, moves, at, KEEP_TRIES), autoplay),
    };
  }, [act, game]);
  const { jump } = actions;
  const flip = useCallback(() => setFlipped((value) => !value), []);
  const isPlaying = playing && canNext;
  const togglePlay = () => act((place) => (canNext ? place : toStep(game, place, 0)), !isPlaying);
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(
      () => setPlace((place) => toStep(game, place, stepOf(place) + 1)),
      AUTOPLAY_MS,
    );
    return () => clearTimeout(timer);
  }, [isPlaying, place, game]);

  const startReview = () => {
    setScreen('review');
    jump(1);
  };
  const showSummary = () => {
    setScreen('summary');
    jump(0);
  };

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
      if (screen === 'summary' && event.key.startsWith('Arrow')) setScreen('review');
      action();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [actions, flip, screen]);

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
    /** Whether chess.com may know the players' pictures and countries. */
    lookUp: record.source === 'chesscom' || Boolean(record.url?.includes('chess.com/')),
    screen,
    startReview,
    showSummary,
    ply,
    last,
    playing: isPlaying,
    togglePlay,
    orientation: flipped ? otherColor(base) : base,
    flip,
    current,
    score,
  };
}
export type ReviewController = ReturnType<typeof useReview>;

/** White's share of the eval bar and graph, 0-100: the win chance, and all or nothing for a mate. */
export function whiteShare(score: Score): number {
  if (score.kind === 'mate') return score.winner === 'white' ? 100 : 0;
  return winPercent(score, 'white');
}

/** A move with its number: "13. Bb4" or "13… Nxe4". */
export const numbered = (move: Pick<ParsedMove, 'moveNumber' | 'color' | 'san'>) =>
  `${move.moveNumber}${move.color === 'white' ? '.' : '…'} ${move.san}`;

/** One-line verdict for the feedback card, e.g. "cxb5 is best" or "Blunder — Kh8 was best". */
export function headline({ current }: Pick<ReviewController, 'current'>): string {
  if (!current) return 'Starting position';
  const { move, review } = current;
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
    default:
      return `${CLASS_LABEL[review.classification]} — ${review.bestMove?.san ?? 'another move'} was best`;
  }
}
