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

/**
 * Everything the review needs: where we are in the game, and how to move around.
 */
export function useReview(data: ReviewData) {
  const { record, game, review, me } = data;
  const last = game.moves.length;
  const [screen, setScreen] = useState<'summary' | 'review'>('summary');
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [playing, setPlaying] = useState(false);

  const go = useCallback((target: number) => setPly(Math.max(0, Math.min(last, target))), [last]);
  /** Jump made by the user: also stops autoplay. */
  const jump = useCallback(
    (target: number) => {
      setPlaying(false);
      go(target);
    },
    [go],
  );
  const flip = useCallback(() => setFlipped((value) => !value), []);
  const isPlaying = playing && ply < last;
  const togglePlay = () => {
    if (isPlaying) {
      setPlaying(false);
      return;
    }
    if (ply >= last) go(0);
    setPlaying(true);
  };
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => go(ply + 1), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [isPlaying, ply, go]);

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
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const actions: Record<string, () => void> = {
        ArrowLeft: () => jump(ply - 1),
        ArrowRight: () => jump(ply + 1),
        ArrowUp: () => jump(0),
        ArrowDown: () => jump(last),
        f: flip,
        F: flip,
      };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      if (screen === 'summary' && event.key.startsWith('Arrow')) setScreen('review');
      action();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [jump, flip, ply, last, screen]);

  /** The move on the board; its review is null until the analysis gets there. */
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
  /** The latest known evaluation, while the one for this move is still to come. */
  const score: Score = (review.evals[ply] ?? review.evals.at(-1))?.lines[0].score ?? {
    kind: 'cp',
    cp: 0,
  };
  return {
    ...data,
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
    jump,
    first: () => jump(0),
    previous: () => jump(ply - 1),
    next: () => jump(ply + 1),
    end: () => jump(last),
    playing: isPlaying,
    togglePlay,
    orientation: flipped ? otherColor(base) : base,
    flip,
    current,
    score,
    fen: current ? current.move.fenAfter : game.initialFen,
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
