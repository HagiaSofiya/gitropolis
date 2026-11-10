import { describe, expect, it } from 'vitest';
import { exactCountBudget, reservedCalls, selectExactRepos } from '../../src/data/budget';
import { Cache, type StorageLike } from '../../src/data/cache';
import { fetchActivity, fetchCommitCount, fetchRepos } from '../../src/data/fetchers';
import { GitHubClient, GitHubError } from '../../src/data/github';
import { parseLastPage } from '../../src/data/parseLink';
import { parseQuota } from '../../src/data/quota';
import { estimateCommits } from '../../src/city/estimate';
import type { Repo } from '../../src/types';

function memoryStorage(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

function repo(over: Partial<Repo> & { id: number }): Repo {
  return {
    name: `r${over.id}`, fullName: `u/r${over.id}`, description: null, language: 'TypeScript',
    stars: 0, forks: 0, sizeKb: 100, archived: false, fork: false,
    pushedAt: '2026-01-01T00:00:00Z', createdAt: '2025-01-01T00:00:00Z', topics: [], htmlUrl: '', ...over,
  };
}

describe('parseLastPage', () => {
  const link =
    '<https://api.github.com/repositories/1/commits?per_page=1&page=2>; rel="next", ' +
    '<https://api.github.com/repositories/1/commits?per_page=1&page=1234>; rel="last"';
  it('reads the last page', () => expect(parseLastPage(link)).toBe(1234));
  it('returns null without a header', () => {
    expect(parseLastPage(null)).toBeNull();
    expect(parseLastPage('')).toBeNull();
  });
  it('returns null without rel="last"', () => {
    expect(parseLastPage('<https://x.test/?page=2>; rel="next"')).toBeNull();
  });
});

describe('parseQuota', () => {
  it('parses headers and converts reset to ms', () => {
    const h = new Headers({ 'x-ratelimit-remaining': '41', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': '1700000000' });
    expect(parseQuota(h)).toEqual({ remaining: 41, limit: 60, resetAt: 1_700_000_000_000 });
  });
  it('returns null when headers are missing', () => expect(parseQuota(new Headers())).toBeNull());
});

describe('Cache', () => {
  it('serves fresh values and expires them after the TTL', () => {
    let now = 1000;
    const c = new Cache(memoryStorage(), () => now);
    c.write('k', { a: 1 }, 500);
    expect(c.fresh('k')).toEqual({ a: 1 });
    now = 1499;
    expect(c.fresh('k')).toEqual({ a: 1 });
    now = 1500;
    expect(c.fresh('k')).toBeNull();
  });
  it('keeps expired entries readable for their etag', () => {
    let now = 0;
    const c = new Cache(memoryStorage(), () => now);
    c.write('k', 1, 10, 'W/"abc"');
    now = 100;
    expect(c.fresh('k')).toBeNull();
    expect(c.read('k')?.etag).toBe('W/"abc"');
  });
  it('is a no-op without storage', () => {
    const c = new Cache(null);
    c.write('k', 1, 10);
    expect(c.fresh('k')).toBeNull();
  });
});

describe('budget', () => {
  it('holds back reserved calls and a safety margin', () => {
    expect(reservedCalls(2)).toBe(6);
    expect(exactCountBudget(60, 6)).toBe(52);
    expect(exactCountBudget(3, 6)).toBe(0);
  });
  it('selects most recently pushed non-forks within budget', () => {
    const repos = [
      repo({ id: 1, pushedAt: '2026-01-01T00:00:00Z' }),
      repo({ id: 2, pushedAt: '2026-03-01T00:00:00Z' }),
      repo({ id: 3, pushedAt: '2026-04-01T00:00:00Z', fork: true }),
      repo({ id: 4, pushedAt: '2026-02-01T00:00:00Z' }),
    ];
    expect(selectExactRepos(repos, 2).map((r) => r.id)).toEqual([2, 4]);
    expect(selectExactRepos(repos, 0)).toEqual([]);
  });
});

describe('estimateCommits', () => {
  it('is at least 1 and grows with size, stars and age', () => {
    const base = { sizeKb: 0, stars: 0, createdAt: '2026-01-01T00:00:00Z', pushedAt: '2026-01-01T00:00:00Z' };
    expect(estimateCommits(base)).toBeGreaterThanOrEqual(1);
    expect(estimateCommits({ ...base, sizeKb: 10_000 })).toBeGreaterThan(estimateCommits(base));
    expect(estimateCommits({ ...base, stars: 500 })).toBeGreaterThan(estimateCommits(base));
    expect(estimateCommits({ ...base, pushedAt: '2028-01-01T00:00:00Z' })).toBeGreaterThan(estimateCommits(base));
  });
});

function rawRepo(id: number, fork = false) {
  return {
    id, name: `r${id}`, full_name: `u/r${id}`, description: null, language: 'Go',
    stargazers_count: 0, forks_count: 0, size: 1, archived: false, fork,
    pushed_at: '2026-01-01T00:00:00Z', created_at: '2025-01-01T00:00:00Z', html_url: '',
  };
}

function clientWith(handler: (url: string) => Response, token: string | null = null) {
  const urls: string[] = [];
  const auth: (string | null)[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    urls.push(String(input));
    auth.push(new Headers(init?.headers).get('authorization'));
    return handler(String(input));
  }) as typeof fetch;
  const client = new GitHubClient({ cache: new Cache(memoryStorage()), getToken: () => token, fetchImpl });
  return { client, urls, auth };
}

describe('fetchCommitCount', () => {
  it('uses the Link header last page', async () => {
    const { client } = clientWith(() =>
      new Response('[{}]', { headers: { link: '<https://api.github.com/x?per_page=1&page=77>; rel="last"' } }));
    expect(await fetchCommitCount(client, 'u/r')).toEqual({ count: 77, exact: true });
  });
  it('counts 1 when there is a single page with one commit', async () => {
    const { client } = clientWith(() => new Response('[{}]'));
    expect(await fetchCommitCount(client, 'u/r')).toEqual({ count: 1, exact: true });
  });
  it('treats 409 (empty repo) as zero', async () => {
    const { client } = clientWith(() => new Response('{}', { status: 409 }));
    expect(await fetchCommitCount(client, 'u/r')).toEqual({ count: 0, exact: true });
  });
  it('serves the second call from cache without losing the count', async () => {
    const { client, urls } = clientWith(() =>
      new Response('[{}]', { headers: { link: '<https://api.github.com/x?page=9>; rel="last"' } }));
    await fetchCommitCount(client, 'u/r');
    expect(await fetchCommitCount(client, 'u/r')).toEqual({ count: 9, exact: true });
    expect(urls).toHaveLength(1);
  });
});

describe('fetchRepos', () => {
  it('filters forks, applies the cap, and stops paging once the cap is met', async () => {
    const page = (start: number) => Array.from({ length: 100 }, (_, i) => rawRepo(start + i, (start + i) % 2 === 0));
    const { client, urls } = clientWith((url) => {
      const p = Number(new URL(url).searchParams.get('page'));
      return new Response(JSON.stringify(page((p - 1) * 100 + 1)));
    });
    const { repos, pagesFetched } = await fetchRepos(client, 'u', { includeForks: false, cap: 60 });
    expect(repos).toHaveLength(60);
    expect(repos.every((r) => !r.fork)).toBe(true);
    expect(pagesFetched).toBe(2);
    expect(urls).toHaveLength(2);
  });
  it('includes forks when asked', async () => {
    const { client } = clientWith(() => new Response(JSON.stringify([rawRepo(1, true), rawRepo(2)])));
    const { repos } = await fetchRepos(client, 'u', { includeForks: true });
    expect(repos).toHaveLength(2);
  });
});

describe('fetchActivity', () => {
  const now = Date.parse('2026-06-30T00:00:00Z');
  const events = [
    { type: 'PushEvent', created_at: '2026-06-20T00:00:00Z' },
    { type: 'WatchEvent', created_at: '2026-06-10T00:00:00Z' },
    { type: 'PushEvent', created_at: '2026-03-01T00:00:00Z' },
  ];
  it('counts only the last 30 days and splits out pushes', async () => {
    const { client } = clientWith(() => new Response(JSON.stringify(events)));
    expect(await fetchActivity(client, 'u', now)).toEqual({ events30d: 2, pushes30d: 1 });
  });
  it('uses the orgs endpoint for organisations', async () => {
    const { client, urls } = clientWith(() => new Response('[]'));
    await fetchActivity(client, 'acme', now, true);
    expect(urls[0]).toContain('/orgs/acme/events');
  });
});

describe('GitHubClient', () => {
  it('maps 404 to not-found', async () => {
    const { client } = clientWith(() => new Response('{}', { status: 404 }));
    await expect(client.get('/users/nobody')).rejects.toMatchObject({ kind: 'not-found' });
  });
  it('maps an exhausted 403 to rate-limited with the reset time', async () => {
    const { client } = clientWith(() =>
      new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': '1700000000' } }));
    const err = await client.get('/users/x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect(err).toMatchObject({ kind: 'rate-limited', resetAt: 1_700_000_000_000 });
  });
  it('maps a thrown fetch to network', async () => {
    const client = new GitHubClient({
      cache: new Cache(null), getToken: () => null,
      fetchImpl: (async () => { throw new TypeError('offline'); }) as typeof fetch,
    });
    await expect(client.get('/users/x')).rejects.toMatchObject({ kind: 'network' });
  });
  it('sends the token only to api.github.com and refuses other origins', async () => {
    const { client, auth } = clientWith(() => new Response('{}'), 'tok');
    await client.get('/users/x');
    expect(auth[0]).toBe('Bearer tok');
    await expect(client.get('https://evil.example/steal')).rejects.toThrow(/non-GitHub/);
    expect(auth).toHaveLength(1);
  });
  it('revalidates a stale entry with its etag and reuses the body on 304', async () => {
    let now = 0;
    const seen: (string | null)[] = [];
    const fetchImpl = (async (_u: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers).get('if-none-match'));
      return seen.length === 1
        ? new Response('{"v":1}', { headers: { etag: 'W/"e1"' } })
        : new Response(null, { status: 304 });
    }) as typeof fetch;
    const realNow = Date.now;
    Date.now = () => now;
    try {
      const client = new GitHubClient({ cache: new Cache(memoryStorage(), () => now), getToken: () => null, fetchImpl });
      await client.get('/users/x', { ttlMs: 10 });
      now = 100;
      const res = await client.get<{ v: number }>('/users/x', { ttlMs: 10 });
      expect(seen).toEqual([null, 'W/"e1"']);
      expect(res.data).toEqual({ v: 1 });
    } finally {
      Date.now = realNow;
    }
  });
});
