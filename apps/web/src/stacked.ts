import { useSyncExternalStore } from 'react';

/** Phones, and other windows too narrow for the board and the panel side by side. As in app.css. */
const query = matchMedia('(max-width: 1023px)');
const listen = (onChange: () => void) => {
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
export const useStacked = () => useSyncExternalStore(listen, () => query.matches);
