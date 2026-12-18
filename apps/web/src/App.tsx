import { useParams } from 'react-router';
import { ErrorBoundary } from './ErrorBoundary';
import { GameList } from './library/GameList';
import { BoardPanel } from './review/Board';
import { GamePanels } from './review/GamePanels';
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

/** Before a game is picked: an untouched board next to the list of games. */
function Home() {
  const { username } = useSettings();
  const bar = { rating: null, seconds: null, toMove: false };
  return (
    <>
      <div className="cl-board" data-hidden-on-phones>
        <BoardPanel
          fen={START}
          orientation="white"
          score={{ kind: 'cp', cp: 0 }}
          shown={null}
          bars={{
            white: <PlayerBar {...bar} color="white" name={username} lookUp />,
            black: <PlayerBar {...bar} color="black" name="Opponent" lookUp={false} />,
          }}
        />
      </div>
      <div className="cl-side">
        <GameList key={username} username={username} />
      </div>
    </>
  );
}
