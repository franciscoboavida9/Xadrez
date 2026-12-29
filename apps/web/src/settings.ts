import { useSyncExternalStore } from 'react';
import { STRENGTHS, type Strength } from '@chess-review/core';
import { remember, remembered } from './storage/local';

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
    const saved = JSON.parse(remembered(KEY) ?? '{}') as Partial<Settings>;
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

export const getSettings = () => current;
export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  // What another tab saved stays. This tab goes on with its own, so an open review does not start again.
  remember(KEY, JSON.stringify({ ...load(), ...change }));
  for (const listener of listeners) listener();
}
export const useSettings = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getSettings);
