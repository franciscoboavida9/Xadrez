import { CONFIG } from './config';

/**
 * Accuracy close to chess.com's, which is secret. `loss` is the share of winning chances (0-1) a move
 * gives up, on a flatter win-chance curve than its label's (`moveLoss` with CONFIG.accuracy.slope).
 * The constants are fitted on real games with
 * chess.com's accuracies (scripts/fit-accuracy.ts). For Lichess's own formula, see lichess.ts.
 */
export const moveAccuracy = (loss: number): number =>
  100 * Math.exp(-CONFIG.accuracy.decay * Math.max(0, loss));

/**
 * One player's accuracy over a game: an average of the moves in which bad moves count for more than
 * in an ordinary one (a power mean). Null without moves.
 */
export function gameAccuracy(losses: number[]): number | null {
  if (losses.length === 0) return null;
  const { power } = CONFIG.accuracy;
  // At least 1, so that a single terrible move does not erase the whole game.
  const sum = losses.reduce((total, loss) => total + Math.max(1, moveAccuracy(loss)) ** power, 0);
  return Math.min(100, (sum / losses.length) ** (1 / power));
}
