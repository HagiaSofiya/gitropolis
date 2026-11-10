import { useSyncExternalStore } from 'react';
import type { Quota } from '../types';
import { Cache, browserStorage } from './cache';
import { GitHubClient } from './github';
import { getToken } from './token';

let quota: Quota | null = null;
const listeners = new Set<() => void>();

/** One shared client for the page, so every response updates the same quota readout. */
export const client = new GitHubClient({
  cache: new Cache(browserStorage()),
  getToken,
  onQuota: (q) => {
    quota = q;
    listeners.forEach((l) => l());
  },
});

export const getQuota = (): Quota | null => quota;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useQuota(): Quota | null {
  return useSyncExternalStore(subscribe, getQuota);
}
