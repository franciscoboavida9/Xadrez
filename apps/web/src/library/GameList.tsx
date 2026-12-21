import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon } from '../review/icons';
import { PanelHead } from '../review/PanelHead';
import { Avatar, Flag } from '../review/PlayerBar';
import { STAR } from '../review/classes';
import { STRENGTHS, type ByColor, type Strength } from '@chess-review/core';
import { updateSettings, useSettings } from '../settings';
import { store, type GameInfo } from '../storage';
import { useStored } from '../storage/hooks';
import { ownAccuracies } from './accuracy';
import { colorOf, formatTimeControl, outcomeFor } from './games';
import { Glyph } from './glyphs';
import { useProfile } from './profiles';
import { addPgn, olderMonth, savedMonth, startOfMonth, syncRecent } from './sync';

/** Where the list was left, so coming back from a game shows the same place. */
const left = { username: '', oldest: null as string | null, scroll: 0 };

/** Step 1: pick a game. */
export function GameList({ username }: { username: string }) {
  const { games, busy, status, hasMore, sync, loadMore } = useGames(username);
  const { strength } = useSettings();
  const analysed = useKept(
    useStored(async () => games && ownAccuracies(games, strength), [games, strength]),
  );
  const [open, setOpen] = useState<'settings' | 'pgn' | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const filled = Boolean(games?.length);
  useLayoutEffect(() => {
    if (!filled || left.username !== username) return;
    // On a phone the page scrolls instead of the list.
    list.current?.scrollTo({ top: left.scroll });
    scrollTo({ top: left.scroll });
  }, [filled, username]);
  const remember = () => {
    left.scroll = Math.max(list.current?.scrollTop ?? 0, scrollY);
  };
  const toggle = (form: 'settings' | 'pgn') => setOpen(open === form ? null : form);
  return (
    <section className="cl-panel" aria-label="My games">
      <PanelHead
        title="My Games"
        left={
          <button
            type="button"
            className="cl-tool"
            aria-label="Sync"
            title="Check chess.com for new games"
            disabled={busy}
            onClick={sync}
          >
            <Icon name="sync" size={22} />
          </button>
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
      <p className="cl-status cl-sync" role="status" title={status}>
        {status}
      </p>
      {open === 'settings' && <SettingsForm />}
      {open === 'pgn' && <PgnForm />}
      <ul className="cl-games" data-testid="game-list" ref={list} onClick={remember}>
        {games?.map((game, i) => {
          const day = dayOf(game);
          const previous = games[i - 1];
          return (
            <GameRow
              key={game.id}
              game={game}
              username={username}
              day={previous && dayOf(previous) === day ? null : day}
              accuracies={analysed && (analysed.get(game.id) ?? game.chesscomAccuracy)}
            />
          );
        })}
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
    </section>
  );
}

/** The last loaded value while a new one loads, so the page does not jump. */
function useKept<T>(loaded: T | undefined): T | undefined {
  const [kept, setKept] = useState(loaded);
  if (loaded !== undefined && loaded !== kept) setKept(loaded);
  return kept;
}

/** One player's games from the newest month with games, going back a month per "Load more". */
function useGames(username: string) {
  /** Oldest month shown, "yyyy/mm". */
  const [oldest, setOldest] = useState(left.username === username ? left.oldest : null);
  useEffect(() => {
    if (left.username !== username) left.scroll = 0;
    Object.assign(left, { username, oldest });
  }, [username, oldest]);
  const [status, setStatus] = useState('Checking chess.com for new games…');
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const working = useRef(false);

  const run = useCallback(async (message: string, work: () => Promise<string>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setStatus(message);
    try {
      setStatus(await work());
    } catch (error) {
      setStatus(`Could not sync: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, []);

  const sync = useCallback(
    () =>
      run('Checking chess.com for new games…', async () => {
        const saved = await savedMonth(username);
        setOldest((month) => month ?? saved);
        const added = await syncRecent(username);
        // Early in a month there may be nothing yet, so go back to the last one with games.
        const newest = await olderMonth(username, null);
        setOldest((month) => month ?? newest);
        if (!newest) setHasMore(false);
        const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const found = added ? `${added} new game${added === 1 ? '' : 's'}` : 'No new games';
        return `${username} · ${found} · checked at ${time}`;
      }),
    [run, username],
  );
  useEffect(() => {
    const timer = setTimeout(() => void sync());
    return () => clearTimeout(timer);
  }, [sync]);

  const loadMore = () =>
    run('Loading older games…', async () => {
      const month = await olderMonth(username, oldest);
      if (!month) {
        setHasMore(false);
        return `${username} · all games loaded`;
      }
      setOldest(month);
      const name = new Date(startOfMonth(month)).toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      return `${username} · games since ${name}`;
    });

  const games = useKept(
    useStored(async () => {
      if (!oldest) return [];
      const games = await store.listGames(startOfMonth(oldest));
      return games.filter((game) => game.source === 'chesscom' && colorOf(game, username));
    }, [oldest, username]),
  );
  return { games, busy, status, hasMore, sync, loadMore };
}

const SPEED = {
  bullet: { glyph: 'bullet', label: 'Bullet' },
  blitz: { glyph: 'blitz', label: 'Blitz' },
  rapid: { glyph: 'rapid', label: 'Rapid' },
  daily: { glyph: 'correspondence', label: 'Daily' },
  unknown: null,
} as const;
const OUTCOME = { win: 'Won', loss: 'Lost', draw: 'Drew' };

function dayOf(game: GameInfo): string {
  const played = new Date(game.playedAt);
  return played.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(played.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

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

function GameRow({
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
}

/** The licence (AGPL-3.0) asks that everyone using the app can get its code. */
const SOURCE = 'https://github.com/franciscoboavida9/chess-review';

const STRENGTH_LABEL: Record<Strength, string> = {
  fast: 'Fast',
  deep: 'Deep (about 3 times slower)',
};

export function SettingsForm() {
  const settings = useSettings();
  const [username, setUsername] = useState(settings.username);
  const [strength, setStrength] = useState(settings.strength);
  const [saved, setSaved] = useState(false);
  const changed = username.trim() !== settings.username || strength !== settings.strength;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    updateSettings({ username: username.trim(), strength });
    setSaved(true);
  };
  return (
    <form className="cl-form" onSubmit={submit}>
      <label>
        chess.com username
        <span className="cl-form-row">
          <input
            className="cl-field"
            autoFocus={!settings.username}
            value={username}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setUsername(event.target.value)}
          />
        </span>
      </label>
      <fieldset>
        <legend>Analysis</legend>
        <span className="cl-form-row">
          {STRENGTHS.map((option) => (
            <label key={option} className="cl-choice">
              <input
                type="radio"
                name="strength"
                checked={strength === option}
                onChange={() => setStrength(option)}
              />
              {STRENGTH_LABEL[option]}
            </label>
          ))}
        </span>
      </fieldset>
      <button
        type="submit"
        className="cl-btn cl-btn-primary"
        disabled={!username.trim() || !changed}
      >
        {saved && !changed ? 'Saved' : 'Save'}
      </button>
      <a className="cl-link cl-source" href={SOURCE} target="_blank" rel="noreferrer">
        Source code (AGPL-3.0)
      </a>
    </form>
  );
}

export function PgnForm() {
  const navigate = useNavigate();
  const [pgn, setPgn] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await navigate(`/game/${await addPgn(pgn)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  return (
    <form className="cl-form" onSubmit={(event) => void submit(event)}>
      <label>
        PGN
        <textarea
          autoFocus
          rows={6}
          className="cl-field"
          value={pgn}
          onChange={(event) => setPgn(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="cl-btn cl-btn-primary" disabled={!pgn.trim()}>
        Analyse this game
      </button>
    </form>
  );
}
