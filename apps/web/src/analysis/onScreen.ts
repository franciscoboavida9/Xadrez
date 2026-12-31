import { IS_PHONE } from '../engine/stockfish';

/**
 * Runs `start` now, and on a phone again each time the user comes back to the page; what it returns
 * stops it. A phone stops a page that is not on screen, in the middle of a search, and the engine then
 * looks as if it hangs. Computers go on. Returns a stop for good.
 */
export function whileOnScreen(start: () => () => void): () => void {
  let stop = start();
  if (!IS_PHONE) return stop;
  const onChange = () => {
    stop();
    stop = document.hidden ? () => {} : start();
  };
  document.addEventListener('visibilitychange', onChange);
  return () => {
    document.removeEventListener('visibilitychange', onChange);
    stop();
  };
}
