import { useEffect, useState } from 'react';
import { store } from '.';

/**
 * Loads from the store and reloads whenever games or analyses change; with a `gameId` not for the
 * results of other games. Undefined while loading. A failure, such as a browser that will not open
 * the database, is thrown for an error boundary.
 */
export function useStored<T>(
  load: () => Promise<T>,
  deps: unknown[],
  gameId?: string,
): T | undefined {
  const [value, setValue] = useState<{ deps: unknown[]; data: T }>();
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void load().then(
        (data) => {
          if (active) setValue({ deps, data });
        },
        (cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause : new Error(String(cause)));
        },
      );
    refresh();
    const unsubscribe = store.subscribe(refresh, gameId);
    return () => {
      active = false;
      unsubscribe();
    };
    // The caller lists what `load` depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  if (error) throw error;
  const current = value && value.deps.every((dep, i) => Object.is(dep, deps[i]));
  return current ? value.data : undefined;
}
