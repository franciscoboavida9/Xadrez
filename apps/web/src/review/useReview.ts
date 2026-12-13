import { Chess } from 'chess.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  describeMove,
  terminalEval,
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
import { engine, nodesFor } from '../engine/stockfish';
import { getSettings } from '../settings';
import type { GameRecord } from '../storage';
import { CLASS_LABEL, KEY_CLASSES } from './classes';

export interface ReviewData {
  record: GameRecord;
  game: ParsedGame;
  /** While the analysis runs this covers the first part of the game only, and can still change. */
  review: GameReview;
  /** Null until the analysis is done. */
  elo: EloEstimate | null;
  /** The colour I played, or null for games I was not part of. */
  me: Color | null;
  analysis: {
    done: boolean;
    /** 0-100 */
    percent: number;
  };
}

export interface Retry {
  ply: number;
  /** `checking` while the engine looks at a move it had not considered. */
  status: 'waiting' | 'checking' | 'wrong' | 'right';
  /** The move that was tried last. */
  san: string | null;
  /** Position to show. */
  fen: string;
}

const other = (color: Color): Color => (color === 'white' ? 'black' : 'white');
const RETRYABLE = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const AUTOPLAY_MS = 1100;
/** A retried move is right if it gives up at most this much win chance. */
const RETRY_TOLERANCE = 2;

/**
 * Everything a review design needs: where we are in the game, and how to move around.
 * With a `startPly` the review opens on that move instead of on the summary.
 */
export function useReview(data: ReviewData, startPly = 0) {
  const { game, review, me } = data;
  const last = game.moves.length;
  const [screen, setScreen] = useState<'summary' | 'review'>(startPly ? 'review' : 'summary');
  const [ply, setPly] = useState(Math.min(last, Math.max(0, startPly)));
  const [flipped, setFlipped] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [retry, setRetry] = useState<Retry | null>(null);

  const go = useCallback(
    (target: number) => {
      setRetry(null);
      setPly(Math.max(0, Math.min(last, target)));
    },
    [last],
  );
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

  const played = game.moves[ply - 1];
  const verdict = review.moves[ply - 1];
  const details = useMemo(
    () => (verdict ? describeMove(game, review, ply) : null),
    [game, review, ply, verdict],
  );
  /** The move on the board; its review is null until the analysis gets there. */
  const current = useMemo(
    (): { move: ParsedMove; review: (MoveReview & MoveDetails) | null } | null =>
      played
        ? { move: played, review: verdict && details ? { ...verdict, ...details } : null }
        : null,
    [played, verdict, details],
  );

  const keyPlies = useMemo(
    () => review.moves.filter((m) => KEY_CLASSES.includes(m.classification)).map((m) => m.ply),
    [review],
  );

  const canRetry = Boolean(
    current?.review?.bestMove && RETRYABLE.has(current.review.classification),
  );
  const startRetry = () => {
    if (!current) return;
    setPlaying(false);
    setRetry({ ply, status: 'waiting', san: null, fen: current.move.fenBefore });
  };
  /** Tries a move in retry mode. Returns whether the piece may stay where it was dropped. */
  const tryMove = (from: string, to: string): boolean => {
    if (!retry || !current || retry.status === 'checking' || retry.status === 'right') return false;
    const chess = new Chess(current.move.fenBefore);
    let move;
    try {
      move = chess.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    const uci = move.from + move.to + (move.promotion ?? '');
    const color = current.move.color;
    const [best] = review.evals[ply - 1]!.lines;
    const attempt = { ply, san: move.san, fen: chess.fen() };
    const decide = (right: boolean) =>
      setRetry((now) =>
        // Ignore the answer if the player moved on in the meantime.
        now === null || now.ply !== ply
          ? now
          : right
            ? { ...attempt, status: 'right' }
            : { ...attempt, status: 'wrong', fen: current.move.fenBefore },
      );
    if (uci === best.pv[0] || chess.isCheckmate()) decide(true);
    else if (uci === current.move.uci) decide(false);
    else {
      setRetry({ ...attempt, status: 'checking' });
      const nodes = nodesFor(getSettings().strength);
      const answer = terminalEval(attempt.fen);
      (answer
        ? Promise.resolve(answer)
        : engine.search({ fen: attempt.fen, nodes }, undefined, true)
      ).then(
        ({ score }) =>
          decide(winPercent(best.score, color) - winPercent(score, color) <= RETRY_TOLERANCE),
        () => decide(false),
      );
    }
    return uci !== current.move.uci;
  };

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
    right: other(base),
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
    orientation: flipped ? other(base) : base,
    flip,
    current,
    score,
    fen: retry?.fen ?? (current ? current.move.fenAfter : game.initialFen),
    keyPlies,
    nextKeyPly: keyPlies.find((p) => p > ply) ?? null,
    retry,
    canRetry,
    startRetry,
    stopRetry: () => setRetry(null),
    tryMove,
  };
}
export type ReviewController = ReturnType<typeof useReview>;

/** One-line verdict for the feedback card, e.g. "cxb5 is best" or "Blunder — Kh8 was best". */
export function headline({ current }: Pick<ReviewController, 'current'>): string {
  if (!current) return 'Starting position';
  const { move, review } = current;
  if (!review) return `${move.san} — still checking`;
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
