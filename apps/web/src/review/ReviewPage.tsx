import { useEffect, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  estimateElo,
  parsePgn,
  reviewGame,
  reviewStart,
  type PositionEval,
} from '@chess-review/core';
import { analysisKey, loadBook } from '../analysis/analyse';
import { queue, useQueue } from '../analysis/queue';
import { colorOf } from '../library/games';
import { DESIGNS, updateSettings, useSettings, type DesignId } from '../settings';
import { store } from '../storage';
import { useStored } from '../storage/hooks';
import { ClassicDesign } from './designs/classic';
import { LibraryDesign } from './designs/library';
import { MaiaDesign } from './designs/maia';
import type { ReviewDesign } from './designs/types';
import { useReview, type ReviewData } from './useReview';

const COMPONENTS: Record<DesignId, ReviewDesign> = {
  classic: ClassicDesign,
  library: LibraryDesign,
  maia: MaiaDesign,
};
const DESIGN_NAME: Record<DesignId, string> = {
  classic: 'A · Classic',
  library: 'B · Library',
  maia: 'C · Maia',
};

export function ReviewPage() {
  const { id = '' } = useParams();
  const { username, strength, design: saved } = useSettings();
  const [params] = useSearchParams();
  const startPly = Number(params.get('ply')) || 0;
  const asked = params.get('design') as DesignId | null;
  const design = asked && DESIGNS.includes(asked) ? asked : saved;

  const loaded = useStored(async () => {
    const [record, analysis, book] = await Promise.all([
      store.getGame(id),
      store.getAnalysis(analysisKey(id, strength)),
      loadBook(),
    ]);
    return { record, analysis, book };
  }, [id, strength]);

  const record = loaded?.record;
  const analysis = loaded?.analysis;
  const ready = Boolean(record);
  const missing = ready && !analysis;
  useEffect(() => (ready ? queue.view(id, missing) : undefined), [ready, missing, id]);

  const { live, errors } = useQueue();
  const running = missing && live?.gameId === id ? live : null;
  const game = useMemo(() => record && parsePgn(record.pgn), [record]);
  const data = useMemo((): ReviewData | null => {
    if (!loaded?.record || !game) return null;
    const { record, analysis, book } = loaded;
    const me = colorOf(record, username);
    if (!analysis) {
      // Show the part that is known without gaps, so every number is based on real results.
      const evals = running?.evals ?? [];
      const gap = evals.findIndex((evaluation) => !evaluation);
      const known = (gap < 0 ? evals : evals.slice(0, gap)) as PositionEval[];
      return {
        record,
        game,
        review: reviewStart(game, known, book),
        elo: null,
        me,
        analysis: { done: false, percent: running?.percent ?? 0 },
      };
    }
    const review = reviewGame(game, analysis.evals, book);
    const elo = estimateElo({
      stats: review.stats,
      maia: analysis.maia,
      timeClass: record.timeClass,
    });
    return { record, game, review, elo, me, analysis: { done: true, percent: 100 } };
  }, [loaded, game, running, username]);

  if (!loaded) return null;
  if (!data)
    return (
      <main className="mx-auto max-w-lg p-8 text-center">
        <h1 className="mb-4 text-2xl font-extrabold">This game is not on this device</h1>
        <p className="mb-6 text-(--muted)">Games are stored per browser. Sync to load yours.</p>
        <Link to="/" className="btn btn-primary">
          Go to my games
        </Link>
      </main>
    );
  return (
    <>
      <nav className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link to="/" className="btn">
          ← My games
        </Link>
        <div
          role="group"
          aria-label="Review design"
          className="flex gap-1 rounded-2xl bg-(--surface) p-1"
        >
          {DESIGNS.map((option) => (
            <Link
              key={option}
              to={`?design=${option}`}
              replace
              aria-current={option === design}
              onClick={() => updateSettings({ design: option })}
              className="rounded-xl px-4 py-2 text-sm font-bold aria-[current=false]:text-(--muted) aria-[current=true]:bg-(--surface-2)"
            >
              {DESIGN_NAME[option]}
            </Link>
          ))}
        </div>
      </nav>
      {missing && errors[id] && (
        <div role="alert" className="card mx-auto mb-4 flex max-w-2xl items-center gap-4 !p-4">
          <p className="flex-1">The analysis stopped: {errors[id]}</p>
          <button type="button" className="btn btn-primary" onClick={() => queue.retry()}>
            Try again
          </button>
        </div>
      )}
      <div data-analysis={data.analysis.done ? 'done' : 'running'}>
        <Loaded key={id} data={data} startPly={startPly} Design={COMPONENTS[design]} />
      </div>
    </>
  );
}

function Loaded({
  data,
  startPly,
  Design,
}: {
  data: ReviewData;
  startPly: number;
  Design: ReviewDesign;
}) {
  return <Design ctl={useReview(data, startPly)} />;
}
