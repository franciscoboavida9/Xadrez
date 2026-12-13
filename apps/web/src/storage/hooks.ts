import { useEffect, useState } from 'react';
import { store } from '.';

/** Loads from the store and reloads whenever games or analyses change. Undefined while loading. */
export function useStored<T>(load: () => Promise<T>, deps: unknown[]): T | undefined {
  const [value, setValue] = useState<{ deps: unknown[]; data: T }>();
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void load().then((data) => {
        if (active) setValue({ deps, data });
      });
    refresh();
    const unsubscribe = store.subscribe(refresh);
    return () => {
      active = false;
      unsubscribe();
    };
    // The caller lists what `load` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  const current = value && value.deps.every((dep, i) => Object.is(dep, deps[i]));
  return current ? value.data : undefined;
}
