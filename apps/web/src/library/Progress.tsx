import { useMemo, useState, type ReactNode, type Ref } from 'react';
import { CONFIG } from '@chess-review/core';
import { queue, useQueue } from '../analysis/queue';
import { IS_PHONE } from '../engine/stockfish';
import { Icon } from '../review/icons';
import { useSettings } from '../settings';
import type { GameInfo } from '../storage';

import { Blunders } from './Blunders';
import { matches, type GameFilter } from './games';
import { left } from './left';
import type { Results } from './results';
import { TrendChart } from './TrendChart';
import {
  figureOf,
  minutesLeft,
  playedGames,
  worstBlunders,
  type Figure,
  type Played,
  type WorstBlunder,
} from './trend';

/** What a game takes in the background in Fast, until some are done. */
const FIRST_SECONDS = IS_PHONE ? 35 : 10;
const MOST_BLUNDERS = 5;

/**
 * How the player's games went, from every analysed one that is saved here. The list may show only
 * the newest months of them.
 */
export function Progress({
  username,
  listed,
  saved,
  results,
  filter,
  filters,
  scroller,
  onLeave,
  onBlunder,
}: {
  username: string;
  /** The games of the list, the ones that "Analyse" is for. */
  listed: GameInfo[] | undefined;
  /** Every game that is saved here, and what is known of them. */
  saved: GameInfo[] | undefined;
  results: Results | undefined;
  filter: GameFilter;
  /** The buttons for it. */
  filters: ReactNode;
  scroller: Ref<HTMLDivElement>;
  /** Before a game is opened. */
  onLeave: () => void;
  onBlunder: (blunder: WorstBlunder | null) => void;
}) {
  const { games, played, blunders } = useMemo(() => {
    const games = saved?.filter((game) => matches(game, filter, username)) ?? [];
    const numbers = results?.numbers ?? new Map<string, null>();
    return {
      games,
      played: playedGames(games, numbers, username),
      blunders: worstBlunders(games, numbers, username, MOST_BLUNDERS),
    };
  }, [saved, results, filter, username]);
  const { waiting } = useQueue();

  if (!results) return null;
  const todo = listed?.filter(({ id }) => results.todo.has(id)).map(({ id }) => id) ?? [];
  const analysed = games.filter(({ id }) => !results.todo.has(id));
  const nothing = analysed.length === 0;
  /** Not one could be worked out: the worker did not load, for example without a connection. */
  const failed = !nothing && analysed.every(({ id }) => results.numbers.get(id) === null);
  const analyse =
    waiting.length > 0 ? (
      <Running />
    ) : (
      todo.length > 0 && (
        <button
          type="button"
          className={nothing ? 'cl-btn cl-btn-primary' : 'cl-btn'}
          onClick={() => queue.add(todo)}
        >
          <Icon name="engine" size={20} />
          Analyse {todo.length} game{todo.length === 1 ? '' : 's'}
        </button>
      )
    );
  if (nothing)
    return (
      <>
        {Object.values(filter).some(Boolean) && filters}
        <div className="cl-analyse cl-analyse-first">{analyse}</div>
      </>
    );
  return (
    <>
      {analyse && <div className="cl-analyse">{analyse}</div>}
      {filters}
      <div className="cl-stats" ref={scroller} onClick={onLeave}>
        {failed && (
          <button type="button" className="cl-btn" onClick={results.ask}>
            Try again
          </button>
        )}
        {played.length > 0 && <Trends played={played} />}
        {blunders.length > 0 && <Blunders blunders={blunders} onShow={onBlunder} />}
      </div>
    </>
  );
}

/** Takes the place of the button while the games are analysed. */
function Running() {
  const state = useQueue();
  const { strength } = useSettings();
  const { total, waiting, paused } = state;
  const done = total - waiting.length;
  const { nodes } = CONFIG.search;
  const first = (FIRST_SECONDS * nodes[strength]) / nodes.fast;
  const pause = paused ? 'Go on' : 'Pause';
  return (
    <div className="cl-batch" data-paused={paused}>
      <p>
        <strong>
          {done} / {total}
        </strong>
        <span>{paused ? 'Paused' : `${minutesLeft(state, first)} min`}</span>
      </p>
      <div
        role="progressbar"
        aria-label="Analysis"
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <span style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <button
        type="button"
        className="cl-tool"
        aria-label={pause}
        title={pause}
        onClick={() => (paused ? queue.resume() : queue.pause())}
      >
        <Icon name={paused ? 'play' : 'pause'} />
      </button>
      <button
        type="button"
        className="cl-tool"
        aria-label="Cancel"
        title="Cancel"
        onClick={() => queue.cancel()}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}

const FIGURES = [
  { name: 'accuracy', label: 'Accuracy', digits: 1 },
  { name: 'elo', label: 'Estimated Elo', digits: 0 },
] as const;

/** Two numbers. The one that is pressed shows its chart. */
function Trends({ played }: { played: Played[] }) {
  const [shown, setShown] = useState<Figure>(left.figure);
  return (
    <section>
      <div className="cl-figures" role="tablist">
        {FIGURES.map(({ name, label, digits }) => {
          const { now, change } = figureOf(played.map((game) => game[name]));
          const by = change === null ? '' : Math.abs(change).toFixed(digits);
          return (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={shown === name}
              onClick={() => {
                left.figure = name;
                setShown(name);
              }}
            >
              <span>{label}</span>
              <strong>{now.toFixed(digits)}</strong>
              {Number(by) > 0 && (
                <span className="cl-change" data-up={change! > 0}>
                  {change! > 0 ? '▲' : '▼'} {by}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <TrendChart played={played} figure={shown} />
    </section>
  );
}
