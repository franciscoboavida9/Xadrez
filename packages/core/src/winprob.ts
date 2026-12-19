import type { Color, Score } from './types';

export const CP_CEILING = 1000;

/** White-POV centipawns, capped at +-1000. Mates count as the cap, as Lichess does. */
export function toCappedCp(score: Score): number {
  if (score.kind === 'mate') return score.winner === 'white' ? CP_CEILING : -CP_CEILING;
  return Math.max(-CP_CEILING, Math.min(CP_CEILING, score.cp));
}

/**
 * Win chance (0-100) for the side the centipawns belong to, on Lichess's curve. `slope` below 1
 * makes the curve flatter, so large advantages still differ from each other.
 */
export function winPercentFromCp(cp: number, slope = 1): number {
  const capped = Math.max(-CP_CEILING, Math.min(CP_CEILING, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * slope * capped)) - 1);
}

export function winPercent(score: Score, pov: Color, slope = 1): number {
  const white = winPercentFromCp(toCappedCp(score), slope);
  return pov === 'white' ? white : 100 - white;
}

export function formatScore(score: Score): string {
  if (score.kind === 'mate') {
    if (score.moves === 0) return '#';
    return `${score.winner === 'white' ? '' : '-'}M${score.moves}`;
  }
  const pawns = score.cp / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(Math.abs(pawns) >= 10 ? 1 : 2)}`;
}
