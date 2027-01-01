import { useState, type ReactNode } from 'react';
import {
  CLASSIFICATIONS,
  needsMaia,
  type Classification,
  type Color,
  type EloEstimate,
  type PlayerStats,
} from '@chess-review/core';
import { useProfile } from '../library/profiles';
import { ClassIcon, classColor, CLASS_LABEL, summaryClasses } from './classes';
import { EvalGraph } from './EvalGraph';
import { Icon } from './icons';
import { BackToGames, PanelHead } from './PanelHead';
import { Avatar, PlayerLink } from './PlayerBar';
import type { ReviewController } from './useReview';

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function resultTitle({ record, me, you }: ReviewController): string {
  if (record.result === '*') return 'Unfinished game';
  if (record.result === '1/2-1/2') return 'Draw';
  const winner: Color = record.result === '1-0' ? 'white' : 'black';
  if (you) return winner === you ? 'You won' : 'You lost';
  if (me) return `${record[winner].name} won`;
  return winner === 'white' ? 'White won' : 'Black won';
}

/** Step 2: the game at a glance. Every row shares the same three columns: label, me, opponent. */
export function Summary({ ctl }: { ctl: ReviewController }) {
  const { record, game, review, elo, left, right, analysis } = ctl;
  const percent = Math.round(analysis.percent);
  const [expanded, setExpanded] = useState(false);
  // Forced moves are not counted, so they have no row.
  const classes = expanded
    ? CLASSIFICATIONS.filter((type) => type !== 'forced')
    : summaryClasses(review.stats);
  // The graph opens the review on the move that was clicked.
  const openAt = (ply: number) => {
    ctl.startReview();
    ctl.jump(ply);
  };

  return (
    <section
      className="cl-panel"
      aria-label="Game summary"
      data-provisional={!analysis.done}
      data-whole={analysis.whole}
    >
      <PanelHead title="Xadrez" left={<BackToGames />} />
      <div className="cl-title">
        <h2>
          {resultTitle(ctl)}
          {record.ending && <small> by {record.ending}</small>}
        </h2>
        {analysis.done ? (
          <p className="cl-status">
            {review.opening?.name ?? record.opening ?? 'Chess game'}, {DATE.format(record.playedAt)}
          </p>
        ) : (
          <Progress percent={percent} whole={analysis.whole} />
        )}
      </div>

      <div className="cl-scroll">
        <div className="cl-summary-graph">
          <EvalGraph ctl={{ ...ctl, jump: openAt }} height="var(--summary-graph)" />
        </div>
        <div className="cl-players">
          <Row label="Players">
            <Player ctl={ctl} color={left} />
            <Player ctl={ctl} color={right} />
          </Row>
          <Row label="Accuracy">
            <Box color={left}>
              <Accuracy stats={review.stats[left]} />
            </Box>
            <Box color={right}>
              <Accuracy stats={review.stats[right]} />
            </Box>
          </Row>
        </div>

        <div className="cl-counts">
          {classes.map((type) => (
            <CountRow
              key={type}
              type={type}
              mine={review.stats[left].counts[type]}
              theirs={review.stats[right].counts[type]}
            />
          ))}
          <button
            type="button"
            className="cl-more"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show less' : 'Show more'}
            <Icon name="chevron" size={20} />
          </button>
        </div>

        <Row label="Estimated Elo">
          <Box color={left}>
            <Elo value={elo?.[left]} />
          </Box>
          <Box color={right}>
            <Elo value={elo?.[right]} />
          </Box>
        </Row>
        <p className="cl-note" data-warning={elo?.tooShort ?? false}>
          {eloNote(elo, analysis.done, needsMaia(game))}
        </p>
      </div>

      <footer className="cl-start">
        <button
          type="button"
          className={analysis.done ? 'cl-btn cl-btn-primary' : 'cl-btn'}
          onClick={ctl.startReview}
        >
          {analysis.done ? 'Start Review' : `Start now · ${percent}%`}
        </button>
      </footer>
    </section>
  );
}

function Progress({ percent, whole }: { percent: number; whole: boolean }) {
  return (
    <div className="cl-status cl-progress">
      <span>{whole ? 'Refining' : 'Analysing'}</span>
      <div
        role="progressbar"
        aria-label="Analysis"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <strong>{percent}%</strong>
    </div>
  );
}

function Accuracy({ stats }: { stats: PlayerStats }) {
  return stats.moves ? <>{stats.accuracy.toFixed(1)}</> : <Empty />;
}

function eloNote(elo: EloEstimate | null, analysed: boolean, unrated: boolean): string {
  if (!elo) return analysed ? 'Estimating from the moves…' : 'Ready when the analysis is done.';
  if (elo.tooShort) return 'This game is too short for a reliable estimate.';
  return unrated
    ? 'Rough estimate from the moves of this game only.'
    : 'Based on the rating and the accuracy in this game.';
}

/** `undefined` while the analysis runs, null when there is no estimate. */
function Elo({ value }: { value: number | null | undefined }) {
  if (value === undefined) return <Empty />;
  return value === null ? <>–</> : <>{value}</>;
}

/** Holds the place of a number that is not known yet. */
function Empty() {
  return <span className="cl-empty" role="img" aria-label="Not ready yet" />;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cl-row">
      <h3 className="cl-label">{label}</h3>
      {children}
    </div>
  );
}

function Player({ ctl, color }: { ctl: ReviewController; color: Color }) {
  const { name } = ctl.record[color];
  const won = ctl.record.result === (color === 'white' ? '1-0' : '0-1');
  const player = ctl.players[color];
  const profile = useProfile(player);
  return (
    <div className="cl-player">
      {ctl.linked && player ? (
        <PlayerLink player={player} name={name}>
          <strong title={name}>{name}</strong>
        </PlayerLink>
      ) : (
        <strong title={name}>{name}</strong>
      )}
      <span className="cl-avatar" data-won={won}>
        <Avatar url={profile?.avatar ?? null} size="100%" />
      </span>
    </div>
  );
}

/** A big number on the colour of that player's pieces. */
function Box({ color, children }: { color: Color; children: ReactNode }) {
  return (
    <div className="cl-box" data-color={color}>
      {children}
    </div>
  );
}

function CountRow({ type, mine, theirs }: { type: Classification; mine: number; theirs: number }) {
  const count = (value: number) => (
    <span className="cl-count" style={{ color: classColor(type) }}>
      {value}
    </span>
  );
  return (
    <div className="cl-row cl-count-row" data-testid={`count-${type}`}>
      <span className="cl-label">{CLASS_LABEL[type]}</span>
      {count(mine)}
      <span className="cl-count-icon" aria-hidden="true">
        <ClassIcon type={type} size="100%" />
      </span>
      {count(theirs)}
    </div>
  );
}
