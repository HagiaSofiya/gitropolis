import type { Quota } from '../types';
import { Cache, TTL } from './cache';
import { parseQuota } from './quota';

const API_ORIGIN = 'https://api.github.com';

export type GitHubErrorKind = 'not-found' | 'rate-limited' | 'network' | 'http';

export class GitHubError extends Error {
  constructor(
    readonly kind: GitHubErrorKind,
    message: string,
    readonly resetAt: number | null = null,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

export interface ApiResponse<T> {
  data: T;
  status: number;
  headers: Pick<Headers, 'get'>;
}

export interface GetOptions {
  ttlMs?: number;
  /** HTTP statuses returned as `{ data: null }` instead of throwing (e.g. 409 for an empty repo). */
  accept?: readonly number[];
  /** Set false when the caller caches a derived value itself (needs headers the cache drops). */
  cache?: boolean;
}

export interface ClientOptions {
  cache: Cache;
  getToken: () => string | null;
  onQuota?: (quota: Quota) => void;
  fetchImpl?: typeof fetch;
}

/**
 * Thin GitHub REST client. It only ever talks to api.github.com, so the
 * personal access token can never be sent anywhere else.
 */
export class GitHubClient {
  private readonly fetchImpl: typeof fetch;

  get cache(): Cache {
    return this.opts.cache;
  }

  constructor(private readonly opts: ClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
  }

  /**
   * GET a JSON endpoint. Responses are cached with a TTL; stale entries are
   * revalidated with If-None-Match, and a 304 does not count against the quota.
   * `acceptStatuses` lets callers treat e.g. 409 (empty repo) as a normal answer.
   */
  async get<T>(path: string, opts: GetOptions = {}): Promise<ApiResponse<T | null>> {
    const ttlMs = opts.ttlMs ?? TTL.repos;
    const acceptStatuses = opts.accept ?? [];
    const useCache = opts.cache ?? true;
    const url = new URL(path, API_ORIGIN);
    if (url.origin !== API_ORIGIN) throw new Error(`Refusing non-GitHub URL: ${url.origin}`);
    const key = url.pathname + url.search;

    const cached = useCache ? this.opts.cache.read<T>(key) : null;
    if (cached && Date.now() - cached.storedAt < cached.ttlMs) {
      return { data: cached.value, status: 200, headers: { get: () => null } };
    }

    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    const token = this.opts.getToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (cached?.etag) headers['If-None-Match'] = cached.etag;

    let res: Response;
    try {
      res = await this.fetchImpl(url.toString(), { headers });
    } catch {
      throw new GitHubError('network', 'Could not reach api.github.com.');
    }

    const quota = parseQuota(res.headers);
    if (quota) this.opts.onQuota?.(quota);

    if (res.status === 304 && cached) {
      this.opts.cache.write(key, cached.value, ttlMs, cached.etag);
      return { data: cached.value, status: 200, headers: res.headers };
    }
    if (res.status === 404) throw new GitHubError('not-found', 'Not found.');
    if (res.status === 403 || res.status === 429) {
      if (quota?.remaining === 0 || res.headers.get('retry-after') || res.status === 429) {
        throw new GitHubError('rate-limited', 'GitHub rate limit reached.', quota?.resetAt ?? null);
      }
    }
    if (acceptStatuses.includes(res.status)) {
      return { data: null, status: res.status, headers: res.headers };
    }
    if (!res.ok) throw new GitHubError('http', `GitHub responded with ${res.status}.`);

    const data = (await res.json()) as T;
    if (useCache) this.opts.cache.write(key, data, ttlMs, res.headers.get('etag'));
    return { data, status: res.status, headers: res.headers };
  }
}
