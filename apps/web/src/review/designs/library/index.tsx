import { BoardPanel } from '../../Board';
import type { ReviewDesign } from '../types';
import { Review } from './Review';
import { Summary } from './Summary';
import './library.css';

/** Design B: a light dashboard of white cards, with accuracy as two large progress rings. */
export const LibraryDesign: ReviewDesign = ({ ctl }) => {
  const summary = ctl.screen === 'summary';
  return (
    <main className="library">
      <div className="library-layout">
        {/* On a phone the summary stands alone: the start position would only push it down. */}
        <div className={`library-card library-board ${summary ? 'max-lg:hidden' : ''}`}>
          <BoardPanel ctl={ctl} />
        </div>
        {summary ? <Summary ctl={ctl} /> : <Review ctl={ctl} />}
      </div>
    </main>
  );
};
