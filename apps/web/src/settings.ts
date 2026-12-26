import { useSyncExternalStore } from 'react';
import { STRENGTHS, type Strength } from '@chess-review/core';

export interface Settings {
  username: string;
  strength: Strength;
  /** Whether the review shows the better move right away. */
  bestLine: boolean;
}

const KEY = 'chess-review-settings';
const DEFAULTS: Settings = {
  /** Empty until the player gives theirs: the app asks first. */
  username: '',
  strength: 'fast',
  bestLine: true,
};
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      username: saved.username?.trim() ?? DEFAULTS.username,
      strength: STRENGTHS.find((s) => s === saved.strength) ?? DEFAULTS.strength,
      bestLine: saved.bestLine !== false,
    };
  } catch {
    return DEFAULTS;
  }
}
let current = load();

const tell = () => listeners.forEach((listener) => listener());
// Saved in another tab: without this, the next change here would undo it.
addEventListener('storage', ({ key }) => {
  if (key !== KEY) return;
  current = load();
  tell();
});

export const getSettings = () => current;
export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  localStorage.setItem(KEY, JSON.stringify(current));
  tell();
}
export const useSettings = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getSettings);
