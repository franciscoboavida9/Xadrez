import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  clockAt,
  describeMove,
  estimateElo,
  needsMaia,
  parsePgn,
  reviewGame,
  reviewStart,
  type Color,
  type PositionEval,
} from '@chess-review/core';
import { analysisKey } from '../analysis/analyse';
import { loadBook } from '../analysis/book';
import { useAnalysis } from '../analysis/useAnalysis';
import { useLineReview } from '../analysis/useLineReview';
import { colorOf, samePlayer } from '../library/games';
import { playerOn } from '../library/sites';
import { useLiveEval } from '../engine/useLiveEval';
import { useSettings } from '../settings';
import { useStacked } from '../stacked';
import { store } from '../storage';
import { useStored } from '../storage/hooks';
import { answerOf } from './answer';
import { BoardPanel } from './Board';
import { Loading } from './Loading';
import { PlayerBar } from './PlayerBar';
import { retryView } from './retry';
import { Review, type Panel } from './Review';
import { Summary } from './Summary';
import { useReview, type OnBoard, type ReviewData } from './useReview';

/**
 * Steps 2 and 3: loads one game, analyses it if needed, and shows its summary and review. With
 * `?ply=` in the address it goes straight to the review of that move, and with `?player=` it is seen
 * from that player's side.
 */
export function GamePanels({ id }: { id: string }) {
  const { username, lichess, strength } = useSettings();
  const [params] = useSearchParams();
  const from = Number(params.get('ply')) || null;
  /** The player whose page led here. Without one it is seen from the user's side. */
  const visited = params.get('player');
  const loaded = useStored(
    async () => {
      const [record, analysis, rating, book] = await Promise.all([
        store.getGame(id),
        store.getAnalysis(analysisKey(id, strength)),
        store.getRating(id),
        loadBook(),
      ]);
      return { record, analysis, rating, book };
    },
    [id, strength],
    id,
  );
  // By its text: the record is read again when the analysis is saved, the game stays the same.
  const pgn = loaded?.record?.pgn;
  const game = useMemo(() => (pgn === undefined ? undefined : parsePgn(pgn)), [pgn]);
  const unrated = Boolean(game && needsMaia(game));
  const { live, error, retry, finished } = useAnalysis(
    id,
    strength,
    Boolean(game && !(loaded?.analysis && (loaded.rating || !unrated))),
  );

  const data = useMemo((): ReviewData | null => {
    if (!loaded?.record || !game) return null;
    const { record, analysis, book } = loaded;
    const rating = loaded.rating ?? finished?.rating;
    const own = [username, playerOn('lichess', lichess)].filter((player) => player);
    const player = visited ?? own.find((name) => colorOf(record, name));
    const me = player ? colorOf(record, player) : null;
    const you = own.some((name) => player && samePlayer(player, name)) ? me : null;
    if (analysis) {
      const review = reviewGame(game, analysis.evals, book);
      // The rating model can still be busy after the engine; until it is done or has failed, the
      // Elo waits rather than showing the rougher fallback for a moment.
      const ratingPending = unrated && !rating && !finished && !error;
      const elo = ratingPending
        ? null
        : estimateElo({
            stats: review.stats,
            maia: rating?.maia ?? null,
            game,
          });
      return {
        record,
        game,
        book,
        review,
        elo,
        me,
        you,
        analysis: { done: true, whole: true, percent: 100 },
      };
    }
    // Show the part that is known without gaps: first looks, replaced by real results as they come.
    const evals = live?.evals ?? [];
    const gap = evals.findIndex((evaluation) => !evaluation);
    const known = (gap < 0 ? evals : evals.slice(0, gap)) as PositionEval[];
    return {
      record,
      game,
      book,
      review: reviewStart(game, known, book),
      elo: null,
      me,
      you,
      analysis: {
        done: false,
        whole: known.length > game.moves.length,
        percent: live?.percent ?? 0,
      },
    };
  }, [loaded, game, unrated, live, username, lichess, visited, finished, error]);

  if (!loaded) return null;
  if (!data)
    return (
      <section className="cl-panel cl-missing">
        <h1>This game is not on this device</h1>
        <p>Games are saved per browser.</p>
        <Link to="/" className="cl-btn cl-btn-primary">
          Go to my games
        </Link>
      </section>
    );
  return <Loaded data={data} from={from} error={error} onRetry={retry} />;
}

function Loaded({
  data,
  from,
  error,
  onRetry,
}: {
  data: ReviewData;
  from: number | null;
  error: string | null;
  onRetry: () => void;
}) {
  const ctl = useReview(data, from);
  const { screen, record, game, ply, last, fen, side } = ctl;
  // On a phone both screens are longer than the window, so each one starts at its top.
  useEffect(() => {
    scrollTo(0, 0);
  }, [screen]);

  const reviewing = screen === 'review';
  const { bestLine } = useSettings();
  const stacked = useStacked();
  const { done } = data.analysis;
  // The loading bar gets a moment to fill up before the summary comes.
  const [filled, setFilled] = useState(done);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setFilled(true), 350);
    return () => clearTimeout(timer);
  }, [done]);
  const line = useLineReview(data, side?.moves ?? null);
  const [panel, setPanel] = useState<Panel>('review');
  const analysing = reviewing && panel === 'analysis';
  // A move that is tried is judged and shown just like a move of the game.
  const { shown, current, score, path } = ctl;
  const found = useMemo((): OnBoard => {
    if (!line || !side) return { move: shown, review: current?.review ?? null, score };
    const played = path.moves.length;
    const verdict = line.review.moves[played - 1];
    return {
      move: shown,
      review: verdict ? { ...verdict, ...describeMove(line.game, line.review, played) } : null,
      score: (line.review.evals[played] ?? line.review.evals.at(-1))?.lines[0].score ?? score,
    };
  }, [line, side, shown, current, score, path]);
  const retry = retryView(ctl.review, ctl.place, found, line?.failed);
  const on = retry?.on ?? found;
  /** Until a retry is solved nothing on the page may say what the better move is. */
  const hidden = retry !== null && retry.status !== 'solved';
  // The engine's lines are the answer: a retry begins in the review, and opening the analysis ends it.
  if (hidden && panel === 'analysis') setPanel('review');
  const openPanel = (next: Panel) => {
    if (hidden && next === 'analysis') ctl.back();
    setPanel(next);
  };
  const live = useLiveEval(analysing ? { fen, ...path } : null);
  // What the review itself found here, until the engine has more.
  const evaluation =
    live?.fen === fen ? live : ((line?.review ?? ctl.review).evals[path.moves.length] ?? null);
  const top = analysing ? evaluation?.lines[0] : undefined;
  const type = (reviewing && on.review?.classification) || null;
  // In the review what was better than this move, in the analysis what to play now.
  const arrow = analysing ? top?.pv[0] : reviewing && answerOf(on, true).better?.uci;
  const toMove: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const bar = (color: Color) => (
    <PlayerBar
      color={color}
      name={record[color].name}
      rating={record[color].rating}
      player={ctl.players[color]}
      onLeave={ctl.linked ? ctl.keepMove : undefined}
      seconds={clockAt(game, side?.start ?? ply, color)}
      toMove={toMove === color && (side !== null || ply < last)}
    />
  );
  return (
    <>
      <div className="cl-board" data-hidden-on-phones={screen === 'summary'}>
        <BoardPanel
          fen={fen}
          orientation={ctl.orientation}
          score={(top ?? on).score}
          move={reviewing && retry?.status !== 'looking' ? on.move : null}
          type={type}
          best={(bestLine && arrow) || null}
          hint={retry?.hint}
          onMove={reviewing ? ctl.play : undefined}
          bars={stacked ? undefined : { white: bar('white'), black: bar('black') }}
        />
      </div>
      <div className="cl-side" data-analysis={data.analysis.done ? 'done' : 'running'}>
        {error && !data.analysis.done && (
          <div role="alert" className="cl-alert">
            <p>The analysis stopped: {error}</p>
            <button type="button" className="cl-btn" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
        {screen === 'summary' ? (
          stacked && !filled && !error ? (
            <Loading ctl={ctl} />
          ) : (
            <Summary ctl={ctl} />
          )
        ) : (
          <Review
            ctl={ctl}
            on={on}
            retry={retry}
            line={line?.review ?? null}
            evaluation={evaluation}
            panel={panel}
            onPanel={openPanel}
          />
        )}
      </div>
    </>
  );
}
