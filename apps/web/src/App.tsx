import { useState } from 'react';
import { useParams } from 'react-router';
import { ErrorBoundary } from './ErrorBoundary';
import { PgnForm, SettingsForm } from './library/forms';
import { GameList } from './library/GameList';
import { nameOf, playerOn, useOwnPlayer } from './library/sites';
import { BoardPanel } from './review/Board';
import { GamePanels } from './review/GamePanels';
import { PanelHead } from './review/PanelHead';
import { PlayerBar } from './review/PlayerBar';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The whole app: the board on the left, one panel on the right. */
export function App() {
  const { id, name, lichess } = useParams();
  const visited = lichess ? playerOn('lichess', lichess) : name;
  return (
    <main className="app">
      <ErrorBoundary key={id ?? visited ?? ''}>
        {id ? <GamePanels key={id} id={id} /> : <Home visited={visited} />}
      </ErrorBoundary>
    </main>
  );
}

/** Before a game is picked: the list of games next to an untouched board. */
function Home({ visited }: { visited: string | undefined }) {
  const own = useOwnPlayer();
  /** Whose games. */
  const username = visited ?? own;
  const bar = { rating: null, seconds: null, toMove: false };
  return (
    <>
      <div className="cl-board" data-hidden-on-phones>
        <BoardPanel
          fen={START}
          orientation="white"
          score={{ kind: 'cp', cp: 0 }}
          move={null}
          type={null}
          best={null}
          bars={{
            white: (
              <PlayerBar
                {...bar}
                color="white"
                name={nameOf(username) || 'You'}
                player={username || null}
              />
            ),
            black: <PlayerBar {...bar} color="black" name="Opponent" player={null} />,
          }}
        />
      </div>
      <div className="cl-side">
        {username ? <GameList key={username} username={username} /> : <FirstVisit />}
      </div>
    </>
  );
}

/** Until a username is saved: ask for it, or for a game to paste. */
function FirstVisit() {
  const [pasting, setPasting] = useState(false);
  return (
    <section className="cl-panel" aria-label="My games">
      <PanelHead title="My Games" />
      <p className="cl-status cl-sync">Enter your username to see your games.</p>
      <SettingsForm />
      {pasting ? (
        <PgnForm />
      ) : (
        <button type="button" className="cl-link cl-source" onClick={() => setPasting(true)}>
          Or paste a PGN
        </button>
      )}
    </section>
  );
}
