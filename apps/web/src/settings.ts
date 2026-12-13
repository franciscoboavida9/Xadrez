import { useSyncExternalStore } from 'react';

export const DESIGNS = ['classic', 'library', 'maia'] as const;
export type DesignId = (typeof DESIGNS)[number];
/** How much thinking time each position gets. */
export const STRENGTHS = ['fast', 'deep'] as const;
export type Strength = (typeof STRENGTHS)[number];

export interface Settings {
  username: string;
  strength: Strength;
  design: DesignId;
}

const KEY = 'chess-review-settings';
const DEFAULTS: Settings = {
  username: 'franciscoboavida',
  strength: 'fast',
  design: 'classic',
};
const listeners = new Set<() => void>();

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return {
      username: saved.username ?? DEFAULTS.username,
      strength: STRENGTHS.find((s) => s === saved.strength) ?? DEFAULTS.strength,
      design: DESIGNS.find((d) => d === saved.design) ?? DEFAULTS.design,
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
