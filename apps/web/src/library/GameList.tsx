import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Icon } from '../review/icons';
import { PanelHead } from '../review/PanelHead';
import { Avatar, Flag } from '../review/PlayerBar';
import { STAR } from '../review/classes';
import { Tabs } from '../review/Tabs';
import type { ByColor } from '@chess-review/core';
import { useQueue } from '../analysis/queue';
import { useStacked } from '../stacked';
import type { GameInfo } from '../storage';
import { useStored } from '../storage/hooks';
import { Filters, SPEED } from './Filters';
import { PgnForm, SettingsForm } from './forms';
import {
  colorOf,
  dayOf,
  formatTimeControl,
  matches,
  NO_FILTER,
  openingGroups,
  outcomeFor,
  type GameFilter,
} from './games';
import { Glyph } from './glyphs';
import { checking, createJobs, mayCheck, onReturn, shared, visit } from './jobs';
import { leaveNothing, left } from './left';
import { useProfile } from './profiles';
import { Progress } from './Progress';
import { useResults } from './results';
import { gamesSince, olderMonth, savedMonth, startOfMonth, syncLate, syncRecent } from './sync';
import type { WorstBlunder } from './trend';

const TABS = [
  { name: '/', label: 'Games', icon: 'games' },
  { name: '/progress', label: 'Progress', icon: 'progress' },
] as const;

/** Step 1: pick a game, or look at how all of them went. */
export function GameList({
  username,
  onBlunder,
}: {
  username: string;
  /** The blunder for the big board, or null for none. */
  onBlunder: (blunder: WorstBlunder | null) => void;
}) {
  const path = useLocation().pathname === '/progress' ? '/progress' : '/';
  const navigate = useNavigate();
  const listed = path === '/';
  const stacked = useStacked();
  const [filter, setFilter] = useState(left.username === username ? left.filter : NO_FILTER);
  const { games, busy, status, hasMore, sync, loadMore } = useGames(username, filter);
  const shown = games?.filter((game) => matches(game, filter, username));
  /** The charts are about every saved game, not only the months in the list. */
  const saved = useStored(
    async () => (listed ? undefined : gamesSince(username, 0)),
    [listed, username],
  );
  const results = useResults(listed ? games : saved);
  const { total, waiting } = useQueue();
  const [open, setOpen] = useState<'settings' | 'pgn' | null>(null);
  /** The status of a failed sync that was asked for in Progress, where the status is not shown. */
  const [failure, setFailure] = useState<string | null>(null);
  /** What scrolls: the list, or the charts. */
  const scroller = useRef<HTMLUListElement & HTMLDivElement>(null);
  const filled = Boolean(listed ? games?.length : results?.numbers.size);
  useLayoutEffect(() => {
    left.path = path;
    if (!filled || left.username !== username) return;
    // On a phone the page scrolls instead.
    scroller.current?.scrollTo({ top: left.scroll[path] });
    scrollTo({ top: left.scroll[path] });
  }, [path, filled, username]);
  const remember = () => {
    left.scroll[path] = Math.max(scroller.current?.scrollTop ?? 0, scrollY);
  };
  const toggle = (form: 'settings' | 'pgn') => setOpen(open === form ? null : form);
  const syncButton = (
    <button
      type="button"
      className="cl-tool"
      aria-label="Sync"
      title="Check chess.com for new games"
      disabled={busy}
      onClick={() => void sync(true).then((failed) => !listed && setFailure(failed))}
    >
      <Icon name="sync" size={22} />
    </button>
  );
  const settingsButton = (
    <button
      type="button"
      className="cl-tool"
      aria-label="Settings"
      title="Settings"
      aria-expanded={open === 'settings'}
      onClick={() => toggle('settings')}
    >
      <Icon name="settings" />
    </button>
  );
  const tabs = (
    <Tabs
      tabs={TABS}
      selected={path}
      onSelect={(next) => {
        if (next === path) return;
        remember();
        void navigate(next);
      }}
      busy={
        waiting.length > 0
          ? {
              '/progress': (
                <>
                  <Icon name="progress" size={20} />
                  {total - waiting.length} / {total}
                </>
              ),
            }
          : undefined
      }
      className={stacked ? 'cl-tabbar' : undefined}
    />
  );
  const filters = (
    <Filters
      filter={filter}
      openings={openingGroups((listed ? games : saved) ?? [])}
      onChange={(next) => {
        setFilter(next);
        leaveNothing();
        scroller.current?.scrollTo({ top: 0 });
      }}
    />
  );
  return (
    <section className="cl-panel" aria-label={listed ? 'My games' : 'Progress'}>
      {stacked ? (
        <PanelHead
          title={listed ? 'My Games' : 'Progress'}
          left={syncButton}
          right={settingsButton}
        />
      ) : (
        <header className="cl-head">
          {syncButton}
          {tabs}
          {settingsButton}
        </header>
      )}
      {(listed || status === failure || saved?.length === 0) && (
        <p className="cl-status cl-sync" role="status" title={status}>
          {status}
        </p>
      )}
      {open === 'settings' && <SettingsForm />}
      {open === 'pgn' && (
        // Only hidden, so a pasted game is still there after a look at Progress.
        <div hidden={!listed}>
          <PgnForm />
        </div>
      )}
      {listed ? (
        <>
          {filters}
          <ul className="cl-games" data-testid="game-list" ref={scroller} onClick={remember}>
            {shown?.map((game, i) => {
              const day = dayOf(game);
              const previous = shown[i - 1];
              const numbers = results?.numbers.get(game.id);
              return (
                <GameRow
                  key={game.id}
                  game={game}
                  username={username}
                  day={previous && dayOf(previous) === day ? null : day}
                  accuracies={
                    numbers === undefined ? undefined : (numbers?.accuracy ?? game.chesscomAccuracy)
                  }
                />
              );
            })}
            {games?.length && !shown?.length ? <li className="cl-day">No games</li> : null}
          </ul>
          <footer className="cl-games-footer">
            <button
              type="button"
              className="cl-btn"
              disabled={busy || !hasMore}
              onClick={() => void loadMore()}
            >
              {hasMore ? 'Load more' : 'No older games'}
            </button>
            <button
              type="button"
              className="cl-link"
              aria-expanded={open === 'pgn'}
              onClick={() => toggle('pgn')}
            >
              Paste PGN
            </button>
          </footer>
        </>
      ) : (
        <Progress
          username={username}
          listed={shown}
          saved={saved}
          results={results}
          filter={filter}
          filters={filters}
          scroller={scroller}
          onLeave={remember}
          onBlunder={onBlunder}
        />
      )}
      {stacked && tabs}
    </section>
  );
}

/** The last loaded value while a new one loads, so the page does not jump. */
function useKept<T>(loaded: T | undefined): T | undefined {
  const [kept, setKept] = useState(loaded);
  if (loaded !== undefined && loaded !== kept) setKept(loaded);
  return kept;
}

/**
 * One player's games from the newest month with games. "Load more" goes back a month, or as far as
 * the next game that `filter` shows.
 */
function useGames(username: string, filter: GameFilter) {
  /** Oldest month shown, "yyyy/mm". */
  const [oldest, setOldest] = useState(left.username === username ? left.oldest : null);
  useEffect(() => {
    if (left.username !== username) leaveNothing();
    Object.assign(left, { username, oldest, filter });
  }, [username, oldest, filter]);
  const [status, setStatus] = useState('Checking chess.com for new games…');
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [{ run, quietly }] = useState(() => createJobs(setStatus, setBusy));

  /** When chess.com will have a newer answer, if a game may be missing. */
  const [again, setAgain] = useState<number | null>(null);
  const { sync, check } = useMemo(() => {
    const late = async (since: number) => {
      const { added, again } = await syncLate(username, since);
      setAgain(again);
      return added;
    };
    const find = shared(async () => {
      const saved = await savedMonth(username);
      setOldest((month) => month ?? saved);
      return (await checking(syncRecent(username))) + (await late(visit.since));
    });
    const show = async (added: number) => {
      // Early in a month there may be nothing yet, so go back to the last one with games.
      const newest = await olderMonth(username, null);
      setOldest((month) => month ?? newest);
      if (!newest) setHasMore(false);
      const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const found = added ? `${added} new game${added === 1 ? '' : 's'}` : 'No new games';
      return `${found} · checked at ${time}`;
    };
    const sync = (asked = false) =>
      run('Checking chess.com for new games…', async () => {
        // Who asks expects a game, like after coming back. A list of just now would have it.
        if (asked) visit.since = Math.max(visit.since, Date.now() - 30_000);
        const added = await find();
        // That may have been a check from before.
        return show(added + (asked ? await late(visit.since) : 0));
      });
    const check = async () => {
      if (mayCheck()) await quietly(async () => show(await find()));
    };
    return { sync, check };
  }, [username, run, quietly]);
  useEffect(() => {
    if (again === null) return;
    const timer = setTimeout(() => void (document.hidden || check()), again - Date.now());
    return () => clearTimeout(timer);
  }, [again, check]);
  useEffect(() => {
    const timer = setTimeout(() => void sync());
    return () => clearTimeout(timer);
  }, [sync]);
  useEffect(() => onReturn(() => void check()), [check]);

  /** What "Load more" may look for: nothing once the list is closed. */
  const wanted = useRef<GameFilter | null>(null);
  useEffect(() => {
    wanted.current = filter;
    return () => {
      wanted.current = null;
    };
  }, [filter]);
  const loadMore = () =>
    run('Loading older games…', async () => {
      let month = oldest;
      let found: boolean;
      do {
        const before = month ? startOfMonth(month) : Infinity;
        month = await olderMonth(username, month);
        if (!month) {
          setHasMore(false);
          return 'All games loaded';
        }
        setOldest(month);
        found = (await gamesSince(username, startOfMonth(month))).some(
          (game) => game.playedAt < before && matches(game, filter, username),
        );
        // Picking another filter ends the search, and so does opening a game.
      } while (!found && wanted.current === filter);
      const name = new Date(startOfMonth(month)).toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return `Games since ${name}`;
    });

  const games = useKept(
    useStored(
      async () => (oldest ? gamesSince(username, startOfMonth(oldest)) : []),
      [oldest, username],
    ),
  );
  return { games, busy, status, hasMore, sync, loadMore };
}

const OUTCOME = { win: 'Won', loss: 'Lost', draw: 'Drew' };

/** Whether an element has been on screen for a moment, so not just scrolled past. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(timer);
      if (entries.at(-1)?.isIntersecting) timer = setTimeout(() => setSeen(true), 150);
    });
    observer.observe(ref.current);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [seen]);
  return { ref, seen };
}

/** Not drawn again while the numbers of other games come in. */
const GameRow = memo(function GameRow({
  game,
  username,
  day,
  accuracies,
}: {
  game: GameInfo;
  username: string;
  /** Heading above the first game of a day. */
  day: string | null;
  /** Null without any, undefined while loading. */
  accuracies: ByColor<number> | null | undefined;
}) {
  const { ref, seen } = useSeen<HTMLLIElement>();
  const color = colorOf(game, username) ?? 'white';
  const opponent = game[color === 'white' ? 'black' : 'white'];
  // chess.com takes one request at a time, so only the rows on screen ask for a picture.
  const profile = useProfile(opponent.name, seen);
  const speed = SPEED[game.timeClass];
  const outcome = outcomeFor(game, color);
  const accuracy = accuracies?.[color].toFixed(1);
  return (
    <li ref={ref}>
      {day && <h2 className="cl-day">{day}</h2>}
      <Link to={`/game/${game.id}`} className="cl-game">
        <span className="cl-game-time">
          {speed && (
            <span role="img" aria-label={speed.label} data-speed={game.timeClass}>
              <Glyph name={speed.glyph} size={24} />
            </span>
          )}
          <small>{formatTimeControl(game.timeControl)}</small>
        </span>
        <Avatar url={profile?.avatar ?? null} size="var(--list-avatar)" />
        <span className="cl-game-name">
          <strong>{opponent.name}</strong>
          <span>({opponent.rating ?? '?'})</span>
          <Flag country={profile?.country ?? null} width={18} />
        </span>
        <span className="cl-outcome" data-outcome={outcome}>
          {outcome !== 'unknown' && (
            <span
              role="img"
              aria-label={OUTCOME[outcome]}
              title={game.ending ? `by ${game.ending}` : undefined}
            >
              <Glyph name={outcome} size={20} />
            </span>
          )}
        </span>
        {accuracies === undefined ? null : accuracy ? (
          <span className="cl-game-accuracy" title="Accuracy">
            {accuracy}
          </span>
        ) : (
          <span className="cl-game-review" role="img" aria-label="Review">
            <span>Review</span>
            <svg viewBox="0 0 24 24" width={28} height={28}>
              <circle cx="12" cy="12" r="11" fill="#fff" />
              <g fill="var(--accent-edge)">{STAR}</g>
            </svg>
          </span>
        )}
      </Link>
    </li>
  );
});
