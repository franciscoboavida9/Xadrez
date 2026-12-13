import { useState } from 'react';
import type { Color } from '@chess-review/core';
import { useProfile } from '../../../library/profiles';
import { ClassIcon, classColor, CLASS_LABEL, summaryClasses } from '../../classes';
import { EvalGraph } from '../../EvalGraph';
import { Avatar } from '../../PlayerBar';
import type { ReviewController } from '../../useReview';
import { Icon } from './icons';

export function Summary({ ctl }: { ctl: ReviewController }) {
  const { left, right, analysis } = ctl;
  // A moment picked on the graph opens the review there.
  const openAt = (ply: number) => {
    ctl.startReview();
    ctl.jump(ply);
  };
  return (
    <section
      className="maia-panel maia-summary"
      aria-label="Game summary"
      data-provisional={!analysis.done}
    >
      <div className="maia-hero">
        <Side ctl={ctl} color={left} />
        <Side ctl={ctl} color={right} />
      </div>
      <Status ctl={ctl} />
      <div className="grid grid-cols-2 gap-3">
        <Accuracy ctl={ctl} color={left} />
        <Accuracy ctl={ctl} color={right} />
      </div>
      <div className="maia-glass p-1.5">
        <EvalGraph ctl={{ ...ctl, jump: openAt }} height={64} />
      </div>
      <Counts ctl={ctl} />
      <div className="maia-dock">
        <button
          type="button"
          className={`maia-btn maia-start ${analysis.done ? 'maia-btn-primary' : ''}`}
          onClick={ctl.startReview}
        >
          {analysis.done ? 'Start Review' : `Start now · ${Math.round(analysis.percent)}%`}
          <Icon name="next" size={24} />
        </button>
      </div>
    </section>
  );
}

/** One line under the hero: progress while the engine works, then what there is to know. */
function Status({ ctl }: { ctl: ReviewController }) {
  const { analysis, elo, review, record } = ctl;
  const percent = Math.round(analysis.percent);
  if (!analysis.done)
    return (
      <div className="maia-status">
        <span>Analysing</span>
        <div
          role="progressbar"
          aria-label="Analysis"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/45"
        >
          <div
            className="h-full origin-left rounded-full bg-(--accent) transition-transform duration-300"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
        <span className="w-11 text-right text-[18px] font-bold tabular-nums">{percent}%</span>
      </div>
    );
  return (
    <p className="maia-status justify-center">
      <span className="truncate">
        {elo?.confidence === 'low'
          ? 'This game is too short for a reliable estimate.'
          : (review.opening?.name ?? record.opening ?? 'Analysis complete')}
      </span>
    </p>
  );
}

/** Half of the hero slab, in the colour of the pieces that player had. */
function Side({ ctl, color }: { ctl: ReviewController; color: Color }) {
  const player = ctl.record[color];
  const onChessCom =
    ctl.record.source === 'chesscom' || Boolean(ctl.record.url?.includes('chess.com/'));
  const profile = useProfile(player.name, onChessCom);
  return (
    <div className="maia-side" data-color={color} data-testid={`summary-${color}`}>
      <div
        className={`flex w-full min-w-0 items-center gap-3 ${color === ctl.right ? 'flex-row-reverse' : ''}`}
      >
        <span className="max-sm:hidden">
          <Avatar name={player.name} url={profile?.avatar ?? null} size={46} />
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[17px] font-bold" title={player.name}>
            {player.name}
          </div>
          <div className="text-[15px]">
            {player.rating === null ? 'No rating' : `Rated ${player.rating}`}
          </div>
        </div>
      </div>
      <div className="maia-elo">
        <span>≈</span>
        {ctl.elo ? ctl.elo[color] : <EloPlaceholder />}
      </div>
      <div className="text-[16px] font-semibold">
        {ctl.elo ? 'Estimated Elo' : 'Elo comes last'}
      </div>
    </div>
  );
}

/** Four empty digits, as tall and wide as the number that will replace them. */
const EloPlaceholder = () => (
  <span className="maia-digits" role="img" aria-label="not estimated yet">
    <i />
    <i />
    <i />
    <i />
  </span>
);

function Accuracy({ ctl, color }: { ctl: ReviewController; color: Color }) {
  const { accuracy, moves } = ctl.review.stats[color];
  const mirrored = color === ctl.right;
  return (
    <div className="maia-glass maia-accuracy-box">
      <div className="maia-accuracy-row" data-mirrored={mirrored}>
        <span className="maia-accuracy">
          {moves ? (
            <>
              {accuracy.toFixed(1)}
              <span className="text-[0.55em]">%</span>
            </>
          ) : (
            '–'
          )}
        </span>
        <span className="text-[16px] font-semibold">Accuracy</span>
      </div>
      <div className="maia-meter mt-2 h-2 overflow-hidden rounded-full bg-black/40">
        <div
          className={`h-full rounded-full bg-(--accent) ${mirrored ? 'ml-auto' : ''}`}
          style={{ width: `${moves ? accuracy : 0}%` }}
        />
      </div>
    </div>
  );
}

function Counts({ ctl }: { ctl: ReviewController }) {
  const { left, right, record } = ctl;
  const { stats } = ctl.review;
  const [open, setOpen] = useState(false);
  const { main, more } = summaryClasses(stats);
  return (
    <div className="maia-glass flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="maia-table h-full w-full table-fixed">
          <thead className="sr-only">
            <tr>
              <th scope="col">{record[left].name}</th>
              <th scope="col">Move class</th>
              <th scope="col">{record[right].name}</th>
            </tr>
          </thead>
          <tbody>
            {(open ? [...main, ...more] : main).map((type) => (
              <tr key={type} data-testid={`count-${type}`}>
                <td className="maia-count text-center" style={{ color: classColor(type) }}>
                  {stats[left].counts[type]}
                </td>
                <th scope="row" className="w-[42%] text-[18px] font-semibold">
                  <span className="mx-auto flex w-[142px] items-center gap-3.5">
                    <ClassIcon type={type} size={30} />
                    {CLASS_LABEL[type]}
                  </span>
                </th>
                <td className="maia-count text-center" style={{ color: classColor(type) }}>
                  {stats[right].counts[type]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="maia-more flex w-full shrink-0 items-center justify-center gap-2 border-t border-white/10 text-[15px] font-semibold -outline-offset-4 hover:bg-(--move-hover)"
      >
        {open ? 'Show less' : 'Show more'}
        <Icon name={open ? 'up' : 'down'} size={18} />
      </button>
    </div>
  );
}
