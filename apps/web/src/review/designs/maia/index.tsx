import { BoardPanel } from '../../Board';
import type { ReviewDesign } from '../types';
import './maia.css';
import { Review } from './Review';
import { Summary } from './Summary';

export const MaiaDesign: ReviewDesign = ({ ctl }) => {
  const summary = ctl.screen === 'summary';
  return (
    <main className="maia">
      <div className="maia-backdrop" />
      <div className="maia-stage">
        {/* On small screens the summary comes alone, so that the ratings are the first thing seen. */}
        <div className={`maia-board ${summary ? 'max-lg:hidden' : ''}`}>
          <BoardPanel ctl={ctl} />
        </div>
        {summary ? <Summary ctl={ctl} /> : <Review ctl={ctl} />}
      </div>
    </main>
  );
};
