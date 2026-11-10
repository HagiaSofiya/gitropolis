export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
  ttlMs: number;
  etag: string | null;
}

const PREFIX = 'gitropolis:v1:';

/**
 * TTL cache over a Storage. Expired entries are kept readable through `read`
 * so their ETag can be used for conditional requests (a 304 is free quota-wise).
 */
export class Cache {
  constructor(
    private readonly storage: StorageLike | null,
    private readonly now: () => number = Date.now,
  ) {}

  read<T>(key: string): CacheEntry<T> | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as CacheEntry<T>) : null;
    } catch {
      return null;
    }
  }

  /** The cached value, or null if absent or past its TTL. */
  fresh<T>(key: string): T | null {
    const entry = this.read<T>(key);
    if (!entry) return null;
    return this.now() - entry.storedAt < entry.ttlMs ? entry.value : null;
  }

  write<T>(key: string, value: T, ttlMs: number, etag: string | null = null): void {
    if (!this.storage) return;
    const entry: CacheEntry<T> = { value, storedAt: this.now(), ttlMs, etag };
    try {
      this.storage.setItem(PREFIX + key, JSON.stringify(entry));
    } catch {
      // quota exceeded or storage disabled: caching is best-effort
    }
  }
}

export const TTL = {
  repos: 60 * 60 * 1000,
  commits: 6 * 60 * 60 * 1000,
  events: 30 * 60 * 1000,
  user: 60 * 60 * 1000,
} as const;

export function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
