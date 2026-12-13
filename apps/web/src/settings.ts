import { useSyncExternalStore } from 'react';

/** How much thinking time each position gets. */
export const STRENGTHS = ['fast', 'deep'] as const;
export type Strength = (typeof STRENGTHS)[number];

export interface Settings {
  username: string;
  strength: Strength;
}

const KEY = 'chess-review-settings';
const DEFAULTS: Settings = {
  username: 'franciscoboavida',
  strength: 'fast',
};
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      username: saved.username ?? DEFAULTS.username,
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
