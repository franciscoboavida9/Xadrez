import { useEffect } from 'react';
import { BoardPanel } from '../../Board';
import type { ReviewDesign } from '../types';
import { Review } from './Review';
import { Summary } from './Summary';
import './classic.css';

/** Design A: one solid panel beside the board, honey on plum, with chunky pressed buttons. */
export const ClassicDesign: ReviewDesign = ({ ctl }) => {
  const { screen } = ctl;
  // On a phone both screens are longer than the window, so each one starts at its top.
  useEffect(() => {
    scrollTo(0, 0);
  }, [screen]);

  return (
    <main className="classic" data-screen={screen}>
      <div className="cl-board">
        <BoardPanel ctl={ctl} />
      </div>
      {screen === 'summary' ? <Summary ctl={ctl} /> : <Review ctl={ctl} />}
    </main>
  );
};
