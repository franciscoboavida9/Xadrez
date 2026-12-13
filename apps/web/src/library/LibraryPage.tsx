import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { estimateElo, type Color } from '@chess-review/core';
import { analysisKey } from '../analysis/analyse';
import { queue, useQueue } from '../analysis/queue';
import { ClassIcon } from '../review/classes';
import { useSettings } from '../settings';
import { store } from '../storage';
import { useStored } from '../storage/hooks';
import { colorOf, formatTimeControl, outcomeFor, type LibraryEntry } from './games';
import { addPgn, loadOlder, syncRecent } from './sync';

const Trends = lazy(async () => ({ default: (await import('./Trends')).Trends }));

const PAGE = 30;

type TimeFilter = 'all' | 'bullet' | 'blitz' | 'rapid' | 'daily';
type Sync =
  | { state: 'idle'; message: string | null; at: number | null }
  /** `older` counts the games found so far in earlier months; null for a normal sync. */
  | { state: 'running'; older: number | null }
  | { state: 'failed'; message: string };

export function LibraryPage() {
  const { username, strength } = useSettings();
  // The first page shows at once; the thousands behind it follow right after.
  const recent = useStored(() => store.listGames(PAGE), []);
  const first = Boolean(recent);
  const all = useStored(async () => {
    if (!first) return undefined;
    await new Promise((painted) => setTimeout(painted));
    return store.listGames();
  }, [first]);
  const games = all ?? recent;
  const summaries = useStored(() => store.listSummaries(), []);
  const { sync, refresh, older } = useSync(username);
  const [time, setTime] = useState<TimeFilter>('all');
  const [color, setColor] = useState<'all' | Color>('all');
  const [opening, setOpening] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [pasting, setPasting] = useState(false);

  const entries = useMemo((): LibraryEntry[] => {
    if (!games || !summaries) return [];
    const analyses = new Map(summaries.map((s) => [s.key, s]));
    return games.map((game) => {
      const mine = colorOf(game, username) ?? 'white';
      const analysis = analyses.get(analysisKey(game.id, strength)) ?? null;
      const elo =
        analysis &&
        estimateElo({
          stats: analysis.summary.stats,
          maia: analysis.maia,
          timeClass: game.timeClass,
        });
      return {
        game,
        color: mine,
        analysis,
        elo: elo && { mine: elo[mine], theirs: elo[mine === 'white' ? 'black' : 'white'] },
      };
    });
  }, [games, summaries, username, strength]);

  const filtered = useMemo(() => {
    const search = opening.trim().toLowerCase();
    return entries.filter(
      ({ game, color: mine, analysis }) =>
        (time === 'all' || game.timeClass === time) &&
        (color === 'all' || mine === color) &&
        (!search ||
          `${analysis?.summary.opening?.name ?? ''} ${game.opening ?? ''}`
            .toLowerCase()
            .includes(search)),
    );
  }, [entries, time, color, opening]);

  if (!games || !summaries) return null;
  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl font-extrabold">My games</h1>
        <button
          type="button"
          className="btn btn-primary"
          disabled={sync.state === 'running'}
          onClick={() => void refresh()}
        >
          {sync.state === 'running' ? 'Syncing…' : 'Sync'}
        </button>
        <button type="button" className="btn" onClick={() => setPasting(true)}>
          Paste PGN
        </button>
        <Link to="/settings" className="btn">
          Settings
        </Link>
        <p className="w-full text-(--muted)" role="status">
          <SyncStatus sync={sync} username={username} total={all?.length} />
        </p>
      </header>

      {pasting && <PastePgn onClose={() => setPasting(false)} />}

      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Time control"
          className="field"
          value={time}
          onChange={(event) => setTime(event.target.value as TimeFilter)}
        >
          <option value="all">All time controls</option>
          <option value="bullet">Bullet</option>
          <option value="blitz">Blitz</option>
          <option value="rapid">Rapid</option>
          <option value="daily">Daily</option>
        </select>
        <select
          aria-label="Colour"
          className="field"
          value={color}
          onChange={(event) => setColor(event.target.value as 'all' | Color)}
        >
          <option value="all">Both colours</option>
          <option value="white">I played White</option>
          <option value="black">I played Black</option>
        </select>
        <input
          type="search"
          aria-label="Opening"
          placeholder="Search an opening"
          className="field min-w-0 flex-1"
          value={opening}
          onChange={(event) => setOpening(event.target.value)}
        />
      </div>

      <BatchPanel entries={filtered} counted={Boolean(all)} />
      <Suspense fallback={<div className="card h-80" />}>
        {filtered.some((entry) => entry.analysis) && <Trends entries={filtered} />}
      </Suspense>
      <WorstBlunders entries={filtered} />

      <section aria-label="Games" className="card !p-3">
        {filtered.length === 0 ? (
          <p className="p-5 text-(--muted)">
            {entries.length ? 'No games match these filters.' : 'Sync or paste a PGN to begin.'}
          </p>
        ) : (
          <ul data-testid="game-list">
            {filtered.slice(0, shown).map((entry) => (
              <GameRow key={entry.game.id} entry={entry} />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-3 p-3">
          <button
            type="button"
            className="btn"
            disabled={filtered.length <= shown && sync.state === 'running'}
            onClick={() => {
              setShown(shown + PAGE);
              // Older months are only fetched once the saved games run out.
              if (filtered.length < shown + PAGE) void older(PAGE);
            }}
          >
            Load more
          </button>
          <button
            type="button"
            className="btn"
            disabled={sync.state === 'running'}
            onClick={() => void older(Infinity)}
          >
            Load full history
          </button>
        </div>
      </section>
    </main>
  );
}

function useSync(username: string) {
  const [sync, setSync] = useState<Sync>({ state: 'idle', message: null, at: null });
  const busy = useRef(false);
  const run = useCallback(async (older: boolean, work: () => Promise<number>, nothing: string) => {
    if (busy.current) return;
    busy.current = true;
    setSync({ state: 'running', older: older ? 0 : null });
    try {
      const added = await work();
      setSync({
        state: 'idle',
        message: added
          ? `${added} ${older ? 'older' : 'new'} game${added === 1 ? '' : 's'}.`
          : nothing,
        at: Date.now(),
      });
    } catch (error) {
      setSync({
        state: 'failed',
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      busy.current = false;
    }
  }, []);
  const refresh = useCallback(
    () =>
      run(
        false,
        async () => {
          const added = await syncRecent(username);
          // Most likely the next one to be opened. Does nothing if it was analysed before.
          const newest = (await store.listGames())[0];
          if (newest && colorOf(newest, username)) queue.add([newest.id]);
          return added;
        },
        'No new games.',
      ),
    [run, username],
  );
  const older = useCallback(
    (minimum: number) =>
      run(
        true,
        () => loadOlder(username, minimum, (added) => setSync({ state: 'running', older: added })),
        'No older games.',
      ),
    [run, username],
  );
  useEffect(() => {
    const timer = setTimeout(() => void refresh());
    return () => clearTimeout(timer);
  }, [refresh]);
  return { sync, refresh, older };
}

function SyncStatus({
  sync,
  username,
  total,
}: {
  sync: Sync;
  username: string;
  total: number | undefined;
}) {
  if (sync.state === 'running')
    return sync.older === null
      ? `${total ?? '…'} games on this device. Checking chess.com for new ones…`
      : `Loading older games… ${sync.older} so far.`;
  if (sync.state === 'failed')
    return `Could not sync: ${sync.message} Your saved games still work.`;
  const time =
    sync.at &&
    new Date(sync.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    <>
      {username}: {total ?? '…'} games on this device. {sync.message}
      {time && ` Checked at ${time}; chess.com can take a while to publish new games.`}
    </>
  );
}

function PastePgn({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [pgn, setPgn] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="card grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        try {
          await navigate(`/game/${await addPgn(pgn)}`);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }}
    >
      <label className="grid gap-2 font-bold">
        PGN
        <textarea
          autoFocus
          rows={7}
          className="field py-3 font-mono !text-sm font-normal"
          value={pgn}
          onChange={(event) => setPgn(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" className="btn btn-primary" disabled={!pgn.trim()}>
          Review this game
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function BatchPanel({ entries, counted }: { entries: LibraryEntry[]; counted: boolean }) {
  const { current, live, waiting, finished, paused } = useQueue();
  const open = entries.filter((entry) => !entry.analysis);
  if (current || waiting.length > 0) {
    const total = finished + waiting.length + (current ? 1 : 0);
    const share = (finished + (live?.percent ?? 0) / 100) / total;
    return (
      <section className="card flex flex-wrap items-center gap-4" aria-label="Background analysis">
        <div className="min-w-0 flex-1">
          <p className="mb-2 font-bold">
            {paused
              ? `Paused: ${waiting.length} of ${total} games to go.`
              : total === 1
                ? 'Getting a game ready…'
                : `Analysing game ${Math.min(total, finished + 1)} of ${total}. Keep this tab open.`}
          </p>
          <div className="h-3 overflow-hidden rounded-full bg-(--surface-2)">
            <div
              className="h-full rounded-full bg-(--accent) transition-[width]"
              style={{ width: `${share * 100}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => (paused ? queue.resume() : queue.pause())}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn" onClick={() => queue.cancel()}>
          Cancel
        </button>
      </section>
    );
  }
  if (open.length === 0) return null;
  const add = (count: number) => queue.add(open.slice(0, count).map((entry) => entry.game.id));
  return (
    <section className="card flex flex-wrap items-center gap-4" aria-label="Background analysis">
      <p className="mr-auto">
        {counted ? (
          <>
            <strong>{entries.length - open.length}</strong> of {entries.length} games analysed
          </>
        ) : (
          'Counting games…'
        )}
      </p>
      <button type="button" className="btn" onClick={() => add(10)}>
        Analyse {Math.min(10, open.length)} newest
      </button>
      {counted && open.length > 10 && (
        <button type="button" className="btn" onClick={() => add(open.length)}>
          Analyse all {open.length}
        </button>
      )}
    </section>
  );
}

function WorstBlunders({ entries }: { entries: LibraryEntry[] }) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const worst = entries
    .flatMap(({ game, color, analysis }) =>
      analysis && game.playedAt >= monthStart
        ? analysis.summary.worst
            .filter((move) => move.color === color && move.classification === 'blunder')
            .map((move) => ({ game, color, move }))
        : [],
    )
    .sort((a, b) => b.move.loss - a.move.loss)
    .slice(0, 3);
  if (worst.length === 0) return null;
  return (
    <section aria-label="Worst blunders this month">
      <h2 className="mb-3 text-xl font-extrabold">Worst blunders this month</h2>
      <ul className="grid gap-4 sm:grid-cols-3">
        {worst.map(({ game, color, move }) => (
          <li key={`${game.id}-${move.ply}`}>
            <Link
              to={`/game/${game.id}?ply=${move.ply}`}
              className="card flex items-center gap-4 !p-5 no-underline hover:brightness-110"
            >
              <ClassIcon type="blunder" size={40} />
              <span>
                <strong className="block text-xl">
                  {Math.ceil(move.ply / 2)}
                  {move.color === 'white' ? '.' : '…'} {move.san}
                </strong>
                <span className="text-(--muted)">
                  vs {game[color === 'white' ? 'black' : 'white'].name}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const OUTCOME = {
  win: { label: 'Won', color: 'var(--c-best)' },
  loss: { label: 'Lost', color: 'var(--c-blunder)' },
  draw: { label: 'Drew', color: 'var(--muted)' },
  unknown: { label: 'Open', color: 'var(--muted)' },
};

function GameRow({ entry: { game, color, analysis, elo } }: { entry: LibraryEntry }) {
  const opponent = game[color === 'white' ? 'black' : 'white'];
  const me = game[color];
  const outcome = OUTCOME[outcomeFor(game, color)];
  const date = new Date(game.playedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const details = [
    date,
    formatTimeControl(game.timeControl),
    analysis?.summary.opening?.name ?? game.opening,
  ];
  return (
    <li className="rounded-2xl odd:bg-white/[0.03]">
      <Link
        to={`/game/${game.id}`}
        className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl px-4 py-3 no-underline hover:bg-white/[0.06]"
      >
        <span
          className="grid h-11 w-16 place-items-center rounded-xl font-extrabold"
          style={{
            color: outcome.color,
            background: `color-mix(in srgb, ${outcome.color} 16%, transparent)`,
          }}
          title={game.ending ? `by ${game.ending}` : undefined}
        >
          {outcome.label}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span
              aria-label={`I played ${color}`}
              role="img"
              className="h-3.5 w-3.5 shrink-0 rounded border border-(--muted)"
              style={{ background: color === 'white' ? '#f4f5f2' : '#1b1f23' }}
            />
            <strong className="truncate">{opponent.name}</strong>
            {opponent.rating !== null && (
              <span className="shrink-0 text-(--muted)">
                {opponent.rating}
                <span className="max-sm:hidden"> vs my {me.rating ?? '?'}</span>
              </span>
            )}
          </span>
          <span className="block truncate text-sm text-(--muted)">
            {details.filter(Boolean).join(' · ')}
          </span>
        </span>
        {analysis && elo ? (
          <span className="flex gap-5 text-right">
            <span>
              <strong className="block text-xl leading-6 tabular-nums">
                {analysis.summary.stats[color].accuracy.toFixed(1)}
              </strong>
              <span className="text-sm text-(--muted)">accuracy</span>
            </span>
            <span>
              <strong className="block text-xl leading-6 tabular-nums">≈{elo.mine}</strong>
              <span className="text-sm text-(--muted)">est. Elo</span>
            </span>
          </span>
        ) : (
          <span className="rounded-xl bg-(--surface-2) px-4 py-2 font-bold">Review</span>
        )}
      </Link>
    </li>
  );
}
