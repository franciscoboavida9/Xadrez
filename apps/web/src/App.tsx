import { useState } from 'react';
import { useParams } from 'react-router';
import type { Color } from '@chess-review/core';
import { ErrorBoundary } from './ErrorBoundary';
import { PgnForm, SettingsForm } from './library/forms';
import { GameList } from './library/GameList';
import type { WorstBlunder } from './library/trend';
import { BoardPanel } from './review/Board';
import { GamePanels } from './review/GamePanels';
import { PanelHead } from './review/PanelHead';
import { PlayerBar } from './review/PlayerBar';
import { useSettings } from './settings';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The whole app: the board on the left, one panel on the right. */
export function App() {
  const { id } = useParams();
  return (
    <main className="app">
      <ErrorBoundary key={id ?? ''}>
        {id ? <GamePanels key={id} id={id} /> : <Home />}
      </ErrorBoundary>
    </main>
  );
}

/** Before a game is picked: the list of games next to an untouched board, or one of the blunders. */
function Home() {
  const { username } = useSettings();
  const [blunder, setBlunder] = useState<WorstBlunder | null>(null);
  const bar = { rating: null, seconds: null, toMove: false };
  /** The players of the blunder's game, with the user at the bottom like in the review. */
  const playerOf = (color: Color) => ({ ...bar, color, ...blunder!.game[color], lookUp: true });
  return (
    <>
      <div className="cl-board" data-hidden-on-phones>
        <BoardPanel
          fen={blunder?.move.fenAfter ?? START}
          orientation={blunder?.color ?? 'white'}
          score={blunder?.score ?? { kind: 'cp', cp: 0 }}
          move={blunder?.move ?? null}
          type={blunder && 'blunder'}
          best={null}
          bars={
            blunder
              ? {
                  white: <PlayerBar {...playerOf('white')} />,
                  black: <PlayerBar {...playerOf('black')} />,
                }
              : {
                  white: (
                    <PlayerBar
                      {...bar}
                      color="white"
                      name={username || 'You'}
                      lookUp={Boolean(username)}
                    />
                  ),
                  black: <PlayerBar {...bar} color="black" name="Opponent" lookUp={false} />,
                }
          }
        />
      </div>
      <div className="cl-side">
        {username ? (
          <GameList key={username} username={username} onBlunder={setBlunder} />
        ) : (
          <FirstVisit />
        )}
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
      <p className="cl-status cl-sync">Enter your chess.com username to see your games.</p>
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
