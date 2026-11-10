import { browserStorage } from './cache';

const KEY = 'gitropolis:token';

export function getToken(): string | null {
  try {
    return browserStorage()?.getItem(KEY) || null;
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  const storage = browserStorage() as Storage | null;
  if (!storage) return;
  try {
    if (token) storage.setItem(KEY, token.trim());
    else storage.removeItem(KEY);
  } catch {
    // ignore
  }
}
