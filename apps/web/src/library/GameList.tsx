import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../review/icons';
import { BackToGames, PanelHead } from '../review/PanelHead';
import { Avatar, Flag, PlayerLink } from '../review/PlayerBar';
import { STAR } from '../review/classes';
import type { ByColor } from '@chess-review/core';
import { updateSettings, useSettings } from '../settings';
import { useStacked } from '../stacked';
import type { GameInfo } from '../storage';
import { useStored } from '../storage/hooks';
import { AnalyseGames } from './AnalyseGames';
import { Filters, SPEED } from './Filters';
import { PgnForm, SettingsForm } from './forms';
import {
  colorOf,
  dayOf,
  formatTimeControl,
  gamePath,
  matches,
  openingGroups,
  outcomeFor,
  samePlayer,
  type GameFilter,
} from './games';
import { Glyph } from './glyphs';
import { checking, createJobs, mayCheck, onReturn, refusal, shared, visit } from './jobs';
import { leftOf } from './left';
import { useProfile } from './profiles';
import { startOfMonth } from './months';
import { useResults } from './results';
import { SitePicker } from './SitePicker';
import { getOwnPlayer, nameOf, playerIn, SITES, siteOf, useOwnPlayer } from './sites';
import { gamesSince, olderMonth, savedMonth, syncLate, syncRecent } from './sync';

/** Step 1: pick a game, of the user or of another player, see `playerOn`. */
export function GameList({ username }: { username: string }) {
  const settings = useSettings();
  const user = useOwnPlayer();
  const own = samePlayer(username, user);
  const name = nameOf(username);
  const stacked = useStacked();
  const [filter, setFilter] = useState(leftOf(username).filter);
  const { games, busy, status, hasMore, sync, loadMore } = useGames(username, filter);
  const shown = games?.filter((game) => matches(game, filter, username));
  const results = useResults(games);
  const todo = results
    ? (shown ?? []).filter(({ id }) => results.todo.has(id)).map(({ id }) => id)
    : [];
  const [open, setOpen] = useState<'settings' | 'pgn' | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const filled = Boolean(games?.length);
  useLayoutEffect(() => {
    if (!filled) return;
    const { scroll } = leftOf(username);
    // On a phone the page scrolls instead.
    list.current?.scrollTo({ top: scroll });
    scrollTo({ top: scroll });
  }, [filled, username]);
  const toggle = (form: 'settings' | 'pgn') => setOpen(open === form ? null : form);
  return (
    <section className="cl-panel" aria-label={own ? 'My games' : `Games of ${name}`}>
      <PanelHead
        title={own ? 'My Games' : name}
        left={
          own ? (
            <button
              type="button"
              className="cl-tool"
              aria-label="Sync"
              title={`Check ${SITES[siteOf(username)].label} for new games`}
              disabled={busy}
              onClick={() => void sync(true)}
            >
              <Icon name="sync" size={22} />
            </button>
          ) : (
            <BackToGames />
          )
        }
        right={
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
        }
      />
      {own && settings.username && settings.lichess && open !== 'settings' && (
        <SitePicker site={settings.site} onPick={(site) => updateSettings({ site })} />
      )}
      <p className="cl-status cl-sync" role="status" title={status}>
        {status}
      </p>
      {open === 'settings' && <SettingsForm />}
      {open === 'pgn' && <PgnForm />}
      <Filters
        filter={filter}
        openings={openingGroups(games ?? [])}
        onChange={(next) => {
          setFilter(next);
          leftOf(username).scroll = 0;
          list.current?.scrollTo({ top: 0 });
        }}
      />
      <ul
        className="cl-games"
        data-testid="game-list"
        ref={list}
        onClick={() => {
          leftOf(username).scroll = Math.max(list.current?.scrollTop ?? 0, scrollY);
        }}
      >
        {shown?.map((game, i) => {
          const day = dayOf(game);
          const previous = shown[i - 1];
          const numbers = results?.numbers.get(game.id);
          return (
            <GameRow
              key={game.id}
              game={game}
              username={username}
              to={gamePath(game.id, username, user)}
              linked={!stacked}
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
        <AnalyseGames todo={todo} />
        <button
          type="button"
          className="cl-link"
          aria-expanded={open === 'pgn'}
          onClick={() => toggle('pgn')}
        >
          Paste PGN
        </button>
      </footer>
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
  const site = siteOf(username);
  const looking = `Checking ${SITES[site].label} for new games…`;
  /** Oldest month shown, "yyyy/mm". */
  const [oldest, setOldest] = useState(leftOf(username).oldest);
  useEffect(() => {
    Object.assign(leftOf(username), { oldest, filter });
  }, [username, oldest, filter]);
  const [status, setStatus] = useState(looking);
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [{ run, quietly }] = useState(() => createJobs(setStatus, setBusy));

  /** Nobody waits for the requests of a list that is closed, and the next list waits behind them. */
  const [{ isOpen, setIsOpen }] = useState(() => {
    let open = false;
    return { isOpen: () => open, setIsOpen: (now: boolean) => void (open = now) };
  });
  useEffect(() => {
    setIsOpen(true);
    return () => setIsOpen(false);
  }, [setIsOpen]);

  /** When chess.com will have a newer answer, if a game may be missing. */
  const [again, setAgain] = useState<number | null>(null);
  const { sync, check } = useMemo(() => {
    /** Shows the first games before the rest of them is there. */
    const showFrom = (month: string) => setOldest((shown) => shown ?? month);
    const late = async (since: number) => {
      const { added, again } = await syncLate(username, since);
      setAgain(again);
      return added;
    };
    const find = shared(async () => {
      const saved = await savedMonth(username);
      setOldest((month) => month ?? saved);
      const added = await checking(site, syncRecent(username, isOpen, showFrom));
      return added + (isOpen() ? await late(visit.since) : 0);
    });
    const show = async (added: number) => {
      // Early in a month there may be nothing yet, so go back to the last one with games.
      const newest = await olderMonth(username, null, isOpen, showFrom);
      setOldest((month) => month ?? newest);
      if (!newest && isOpen()) setHasMore(false);
      const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const found = added ? `${added} new game${added === 1 ? '' : 's'}` : 'No new games';
      return `${found} · checked at ${time}`;
    };
    const sync = (asked = false) =>
      run(looking, async () => {
        // Who asks expects a game, like after coming back. A list of just now would have it.
        if (asked) visit.since = Math.max(visit.since, Date.now() - 30_000);
        // Going from name to name must not go on asking after the site refused.
        const refused = samePlayer(username, getOwnPlayer()) ? null : refusal(site);
        if (refused) {
          const saved = await savedMonth(username);
          setOldest((month) => month ?? saved);
          throw refused;
        }
        const added = await find();
        // That may have been a check from before.
        return show(added + (asked ? await late(visit.since) : 0));
      });
    const check = async () => {
      if (mayCheck(site)) await quietly(async () => show(await find()));
    };
    return { sync, check };
  }, [username, site, looking, run, quietly, isOpen]);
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
        month = await olderMonth(username, month, isOpen, setOldest);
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
      // No game's id: only new games change the list. An analysis would draw every row again.
      'list',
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
  to,
  linked,
  day,
  accuracies,
}: {
  game: GameInfo;
  username: string;
  to: string;
  /** Whether the name opens the opponent's games. On a phone it would be hit by accident. */
  linked: boolean;
  /** Heading above the first game of a day. */
  day: string | null;
  /** Null without any, undefined while loading. */
  accuracies: ByColor<number> | null | undefined;
}) {
  const { ref, seen } = useSeen<HTMLLIElement>();
  const color = colorOf(game, username) ?? 'white';
  const other = color === 'white' ? 'black' : 'white';
  const opponent = game[other];
  const player = playerIn(game, other);
  // The sites take one request at a time, so only the rows on screen ask for a picture.
  const profile = useProfile(player, seen);
  const speed = SPEED[game.timeClass];
  const outcome = outcomeFor(game, color);
  const accuracy = accuracies?.[color].toFixed(1);
  return (
    <li ref={ref}>
      {day && <h2 className="cl-day">{day}</h2>}
      <div className="cl-game">
        <span className="cl-game-name">
          <strong>
            {linked && player ? <PlayerLink player={player} name={opponent.name} /> : opponent.name}
          </strong>
          <span>({opponent.rating ?? '?'})</span>
          <Flag country={profile?.country ?? null} width={18} />
        </span>
        <Link
          to={to}
          className="cl-game-open"
          aria-label={[
            opponent.name,
            speed?.label,
            formatTimeControl(game.timeControl),
            outcome !== 'unknown' && OUTCOME[outcome],
            accuracy ?? 'Review',
          ]
            .filter(Boolean)
            .join(', ')}
        >
          <span className="cl-game-time">
            {speed && (
              <span role="img" aria-label={speed.label} data-speed={game.timeClass}>
                <Glyph name={speed.glyph} size={24} />
              </span>
            )}
            <small>{formatTimeControl(game.timeControl)}</small>
          </span>
          <Avatar url={profile?.avatar ?? null} size="var(--list-avatar)" />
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
      </div>
    </li>
  );
});
