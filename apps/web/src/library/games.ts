import type { Color } from '@chess-review/core';
import type { AnalysisSummary, GameInfo } from '../storage';

/** The colour `username` played, or null if they were not in this game. */
export function colorOf(game: GameInfo, username: string): Color | null {
  const me = username.trim().toLowerCase();
  if (game.white.name.toLowerCase() === me) return 'white';
  if (game.black.name.toLowerCase() === me) return 'black';
  return null;
}

export type Outcome = 'win' | 'loss' | 'draw' | 'unknown';
export function outcomeFor(game: GameInfo, color: Color): Outcome {
  if (game.result === '*') return 'unknown';
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (color === 'white') ? 'win' : 'loss';
}

export function formatTimeControl(timeControl: string | null): string {
  if (!timeControl) return '';
  const daily = /^1\/(\d+)$/.exec(timeControl);
  if (daily) {
    const days = Math.round(Number(daily[1]) / 86400);
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  const [base = '', increment] = timeControl.split('+');
  const seconds = Number(base);
  if (seconds % 60) return increment ? `${seconds}s+${increment}` : `${seconds}s`;
  return increment ? `${seconds / 60}+${increment}` : `${seconds / 60} min`;
}

export interface LibraryEntry {
  game: GameInfo;
  color: Color;
  /** Null until the game is analysed at the chosen strength. */
  analysis: AnalysisSummary | null;
  elo: { mine: number; theirs: number } | null;
}
