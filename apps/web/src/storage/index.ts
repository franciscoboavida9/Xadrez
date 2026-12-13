import { IndexedDbStore } from './indexeddb';
import type { GameStore } from './types';

export * from './types';
/** The one place that decides where data lives. */
export const store: GameStore = new IndexedDbStore();
