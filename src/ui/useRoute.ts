import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { isWeather } from '../city/weather';
import type { Weather } from '../types';

export interface Route {
  user: string | null;
  /** Include forks (hidden by default). */
  forks: boolean;
  /** Load the bundled snapshot instead of calling GitHub. */
  sample: boolean;
  /** Force a weather instead of deriving it from activity (for testing and screenshots). */
  weather: Weather | null;
}

/** Accepts "torvalds", "@torvalds" or a pasted profile URL; returns null if nothing usable remains. */
export function normalizeLogin(input: string): string | null {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .split(/[/?#\s]/)[0];
  return cleaned && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(cleaned) ? cleaned : null;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  return () => window.removeEventListener('popstate', cb);
}

const snapshot = (): string => window.location.search;

export function parseRoute(search: string): Route {
  const p = new URLSearchParams(search);
  const user = p.get('user')?.trim() || null;
  const w = p.get('weather');
  return { user, forks: p.get('forks') === '1', sample: p.get('sample') === '1', weather: isWeather(w) ? w : null };
}

export function routeToSearch(r: Route): string {
  const p = new URLSearchParams();
  if (r.user) p.set('user', r.user);
  if (r.user && r.forks) p.set('forks', '1');
  if (r.user && r.sample) p.set('sample', '1');
  if (r.user && r.weather) p.set('weather', r.weather);
  const s = p.toString();
  return s ? `?${s}` : window.location.pathname;
}

/** The URL is the state: `?user=torvalds` is shareable, and back/forward just work. */
export function useRoute(): [Route, (next: Route) => void] {
  const search = useSyncExternalStore(subscribe, snapshot);
  const route = useMemo(() => parseRoute(search), [search]);
  const go = useCallback((next: Route) => {
    window.history.pushState(null, '', routeToSearch(next));
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);
  return [route, go];
}
