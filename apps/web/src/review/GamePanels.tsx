import { useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import {
  clockAt,
  estimateElo,
  needsMaia,
  parsePgn,
  reviewGame,
  reviewStart,
  type Color,
  type PositionEval,
} from '@chess-review/core';
import { analysisKey, loadBook } from '../analysis/analyse';
import { useAnalysis } from '../analysis/useAnalysis';
import { colorOf } from '../library/games';
import { useSettings } from '../settings';
import { store } from '../storage';
import { useStored } from '../storage/hooks';
import { BoardPanel } from './Board';
import { PlayerBar } from './PlayerBar';
import { Review } from './Review';
import { Summary } from './Summary';
import { useReview, type ReviewData } from './useReview';

/** Steps 2 and 3: loads one game, analyses it if needed, and shows its summary and review. */
export function GamePanels({ id }: { id: string }) {
  const { username, strength } = useSettings();
  const loaded = useStored(async () => {
    const [record, analysis, rating, book] = await Promise.all([
      store.getGame(id),
      store.getAnalysis(analysisKey(id, strength)),
      store.getRating(id),
      loadBook(),
    ]);
    return { record, analysis, rating, book };
  }, [id, strength]);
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
    const me = colorOf(record, username);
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
      return { record, game, review, elo, me, analysis: { done: true, whole: true, percent: 100 } };
    }
    // Show the part that is known without gaps: first looks, replaced by real results as they come.
    const evals = live?.evals ?? [];
    const gap = evals.findIndex((evaluation) => !evaluation);
    const known = (gap < 0 ? evals : evals.slice(0, gap)) as PositionEval[];
    return {
      record,
      game,
      review: reviewStart(game, known, book),
      elo: null,
      me,
      analysis: {
        done: false,
        whole: known.length > game.moves.length,
        percent: live?.percent ?? 0,
      },
    };
  }, [loaded, game, unrated, live, username, finished, error]);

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
  return <Loaded data={data} error={error} onRetry={retry} />;
}

function Loaded({
  data,
  error,
  onRetry,
}: {
  data: ReviewData;
  error: string | null;
  onRetry: () => void;
}) {
  const ctl = useReview(data);
  const { screen, record, game, ply, last, fen, side } = ctl;
  // On a phone both screens are longer than the window, so each one starts at its top.
  useEffect(() => {
    scrollTo(0, 0);
  }, [screen]);

  const shown = screen === 'review' ? ctl.current : null;
  const type = shown?.review?.classification ?? null;
  const toMove: Color = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const bar = (color: Color) => (
    <PlayerBar
      color={color}
      name={record[color].name}
      rating={record[color].rating}
      lookUp={ctl.lookUp}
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
          score={ctl.score}
          move={shown?.move ?? null}
          type={type}
          best={type === 'book' ? null : (shown?.review?.bestMove?.uci ?? null)}
          side={false}
          bars={{ white: bar('white'), black: bar('black') }}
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
        {screen === 'summary' ? <Summary ctl={ctl} /> : <Review ctl={ctl} />}
      </div>
    </>
  );
}
