import { useEffect, useState } from 'react';

/** Runs an async function once per dependency change and returns its result (null until it resolves or if it fails). */
export function useAsync<T>(fn: () => Promise<T>, deps: readonly unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let cancelled = false;
    fn().then(
      (v) => {
        if (!cancelled) setValue(v);
      },
      () => {
        if (!cancelled) setValue(null);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
