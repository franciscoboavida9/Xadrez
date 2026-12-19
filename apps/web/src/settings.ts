import { useSyncExternalStore } from 'react';
import { STRENGTHS, type Strength } from '@chess-review/core';

export interface Settings {
  username: string;
  strength: Strength;
}

const KEY = 'chess-review-settings';
const DEFAULTS: Settings = {
  /** Empty until the player gives theirs: the app asks first. */
  username: '',
  strength: 'fast',
};
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      username: saved.username?.trim() ?? DEFAULTS.username,
      strength: STRENGTHS.find((s) => s === saved.strength) ?? DEFAULTS.strength,
    };
  } catch {
    return DEFAULTS;
  }
}
let current = load();

export const getSettings = () => current;
export function updateSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  localStorage.setItem(KEY, JSON.stringify(current));
  for (const listener of listeners) listener();
}
export const useSettings = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getSettings);
