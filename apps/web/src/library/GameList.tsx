import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon } from '../review/icons';
import { PanelHead } from '../review/PanelHead';
import { STRENGTHS, type Strength } from '@chess-review/core';
import { updateSettings, useSettings } from '../settings';
import { store, type GameInfo } from '../storage';
import { useStored } from '../storage/hooks';
import { colorOf, formatTimeControl, outcomeFor } from './games';
import { addPgn, olderMonth, savedMonth, startOfMonth, syncRecent } from './sync';

/** Where the list was left, so coming back from a game shows the same place. */
const left = { username: '', oldest: null as string | null, scroll: 0 };

/** Step 1: pick a game. */
export function GameList({ username }: { username: string }) {
  const { games, busy, status, hasMore, sync, loadMore } = useGames(username);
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
        {games?.map((game) => (
          <GameRow key={game.id} game={game} username={username} />
        ))}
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

  const loaded = useStored(async () => {
    if (!oldest) return [];
    const games = await store.listGames(startOfMonth(oldest));
    return games.filter((game) => game.source === 'chesscom' && colorOf(game, username));
  }, [oldest, username]);
  // Keep showing the old list while the longer one loads, so the page does not jump.
  const [games, setGames] = useState(loaded);
  if (loaded && loaded !== games) setGames(loaded);
  return { games, busy, status, hasMore, sync, loadMore };
}

const OUTCOME = {
  win: { label: 'Won', color: 'var(--c-best)' },
  loss: { label: 'Lost', color: 'var(--c-blunder)' },
  draw: { label: 'Drew', color: 'var(--muted)' },
  unknown: { label: 'Open', color: 'var(--muted)' },
};

function GameRow({ game, username }: { game: GameInfo; username: string }) {
  const color = colorOf(game, username) ?? 'white';
  const me = game[color];
  const opponent = game[color === 'white' ? 'black' : 'white'];
  const outcome = OUTCOME[outcomeFor(game, color)];
  const played = new Date(game.playedAt);
  const date = played.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(played.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
  return (
    <li>
      <Link to={`/game/${game.id}`} className="cl-game">
        <span
          className="cl-outcome"
          style={{
            color: outcome.color,
            background: `color-mix(in srgb, ${outcome.color} 16%, transparent)`,
          }}
          title={game.ending ? `by ${game.ending}` : undefined}
        >
          {outcome.label}
        </span>
        <span className="cl-game-text">
          <span className="cl-game-names">
            <span
              role="img"
              aria-label={`I played ${color}`}
              className="cl-game-color"
              data-color={color}
            />
            <strong>{opponent.name}</strong>
            <span>({opponent.rating ?? '?'})</span>
          </span>
          <span className="cl-game-details">
            {[`My rating ${me.rating ?? '?'}`, formatTimeControl(game.timeControl), date]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <Icon name="next" size={20} />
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
  const submit = (event: FormEvent) => {
    event.preventDefault();
    updateSettings({ username: username.trim() });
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
          <button
            type="submit"
            className="cl-btn cl-btn-primary"
            disabled={!username.trim() || username.trim() === settings.username}
          >
            Save
          </button>
        </span>
      </label>
      <fieldset>
        <legend>Analysis</legend>
        <span className="cl-form-row">
          {STRENGTHS.map((strength) => (
            <label key={strength} className="cl-choice">
              <input
                type="radio"
                name="strength"
                checked={settings.strength === strength}
                onChange={() => updateSettings({ strength })}
              />
              {STRENGTH_LABEL[strength]}
            </label>
          ))}
        </span>
        <p className="cl-hint">
          Used for the next game you open, also one you already reviewed. Deep is a bit more exact:
          some labels and the accuracy can change. The Elo does not depend on it.
        </p>
      </fieldset>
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
