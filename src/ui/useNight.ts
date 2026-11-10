import { useCallback, useState } from 'react';

const KEY = 'gitropolis:night';

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Day/night preference, remembered across visits (and harmless if storage is blocked). */
export function useNight(): [boolean, () => void] {
  const [night, setNight] = useState(read);
  const toggle = useCallback(() => {
    setNight((n) => {
      try {
        window.localStorage.setItem(KEY, n ? '0' : '1');
      } catch {
        // ignore
      }
      return !n;
    });
  }, []);
  return [night, toggle];
}
