import type { ByColor, Color } from './types';
import { winPercentFromCp } from './winprob';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Move accuracy from the mover's win chances, including Lichess's +1 "uncertainty bonus". */
export function lichessMoveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (winBefore - winAfter));
  return clamp(raw - 3.166924740191411 + 1, 0, 100);
}

function standardDeviation(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

function harmonicMean(xs: number[]): number {
  // Lichess floors each value at 1 so that a single 0 does not erase the whole game.
  return xs.length / xs.reduce((sum, x) => sum + 1 / Math.max(1, x), 0);
}

/**
 * Game accuracy the way Lichess computes it: the average of a volatility-weighted mean and a
 * harmonic mean of the move accuracies.
 *
 * @param cps White-POV centipawns of every position, starting position included.
 */
export function lichessAccuracy(
  cps: number[],
  startColor: Color = 'white',
): ByColor<number | null> {
  const wins = cps.map((cp) => winPercentFromCp(cp));
  const windowSize = clamp(Math.floor((cps.length - 1) / 10), 2, 8);
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(windowSize, wins.length) - 2; i++)
    windows.push(wins.slice(0, windowSize));
  if (wins.length <= windowSize) windows.push(wins);
  else
    for (let i = 0; i + windowSize <= wins.length; i++) windows.push(wins.slice(i, i + windowSize));

  const result = { white: [] as [number, number][], black: [] as [number, number][] };
  for (let i = 0; i + 1 < wins.length; i++) {
    const window = windows[i];
    if (!window) break;
    const weight = clamp(standardDeviation(window), 0.5, 12);
    const whiteMoved = (i % 2 === 0) === (startColor === 'white');
    const [prev, next] = [wins[i]!, wins[i + 1]!];
    const accuracy = whiteMoved ? lichessMoveAccuracy(prev, next) : lichessMoveAccuracy(next, prev);
    result[whiteMoved ? 'white' : 'black'].push([accuracy, weight]);
  }

  const combine = (moves: [number, number][]): number | null => {
    if (moves.length === 0) return null;
    const total = moves.reduce((sum, [, w]) => sum + w, 0);
    const weighted = moves.reduce((sum, [a, w]) => sum + a * w, 0) / total;
    return (weighted + harmonicMean(moves.map(([a]) => a))) / 2;
  };
  return { white: combine(result.white), black: combine(result.black) };
}
