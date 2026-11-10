import type { Activity, CommitInfo, Repo } from '../types';
import { TTL } from './cache';
import { MAX_EVENT_PAGES } from './budget';
import type { GitHubClient } from './github';
import { parseLastPage } from './parseLink';

/** Max buildings drawn. Raised only if the renderer keeps 60fps beyond it. */
export const REPO_CAP = 150;
const PER_PAGE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

interface RawUser {
  login: string;
  type: string;
  avatar_url: string;
  public_repos: number;
}

interface RawRepo {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  size: number;
  archived: boolean;
  fork: boolean;
  pushed_at: string | null;
  created_at: string;
  topics?: string[];
  html_url: string;
}

interface RawEvent {
  type: string;
  created_at: string;
}

export function toRepo(raw: RawRepo): Repo {
  return {
    id: raw.id,
    name: raw.name,
    fullName: raw.full_name,
    description: raw.description,
    language: raw.language,
    stars: raw.stargazers_count,
    forks: raw.forks_count,
    sizeKb: raw.size,
    archived: raw.archived,
    fork: raw.fork,
    pushedAt: raw.pushed_at ?? raw.created_at,
    createdAt: raw.created_at,
    topics: raw.topics ?? [],
    htmlUrl: raw.html_url,
  };
}

export async function fetchUser(client: GitHubClient, login: string) {
  const res = await client.get<RawUser>(`/users/${encodeURIComponent(login)}`, { ttlMs: TTL.user });
  const u = res.data as RawUser;
  return {
    login: u.login,
    avatarUrl: u.avatar_url,
    publicRepos: u.public_repos,
    isOrg: u.type === 'Organization',
  };
}

/**
 * Repos sorted by most recent push. Pages only until `cap` qualifying repos are
 * found, so an account with 1,000+ repos costs about two calls, not eleven.
 */
export async function fetchRepos(
  client: GitHubClient,
  login: string,
  opts: { includeForks: boolean; cap?: number },
): Promise<{ repos: Repo[]; pagesFetched: number }> {
  const cap = opts.cap ?? REPO_CAP;
  const repos: Repo[] = [];
  let pagesFetched = 0;
  for (let page = 1; repos.length < cap; page++) {
    const res = await client.get<RawRepo[]>(
      `/users/${encodeURIComponent(login)}/repos?sort=pushed&direction=desc&per_page=${PER_PAGE}&page=${page}`,
      { ttlMs: TTL.repos },
    );
    pagesFetched++;
    const batch = res.data ?? [];
    for (const raw of batch) {
      if (!opts.includeForks && raw.fork) continue;
      repos.push(toRepo(raw));
    }
    if (batch.length < PER_PAGE) break;
  }
  return { repos: repos.slice(0, cap), pagesFetched };
}

/** Count public events in the 30 days before `now`. Stops once events get older than that. */
export async function fetchActivity(
  client: GitHubClient,
  login: string,
  now: number = Date.now(),
  isOrg = false,
): Promise<Activity> {
  const cutoff = now - 30 * DAY_MS;
  // An org's own /users/{org}/events/public is nearly empty; its activity lives under /orgs/.
  const base = isOrg
    ? `/orgs/${encodeURIComponent(login)}/events`
    : `/users/${encodeURIComponent(login)}/events/public`;
  let events30d = 0;
  let pushes30d = 0;
  for (let page = 1; page <= MAX_EVENT_PAGES; page++) {
    const res = await client.get<RawEvent[]>(
      `${base}?per_page=${PER_PAGE}&page=${page}`,
      { ttlMs: TTL.events },
    );
    const batch = res.data ?? [];
    let reachedOld = false;
    for (const ev of batch) {
      if (Date.parse(ev.created_at) < cutoff) {
        reachedOld = true;
        continue;
      }
      events30d++;
      if (ev.type === 'PushEvent') pushes30d++;
    }
    if (reachedOld || batch.length < PER_PAGE) break;
  }
  return { events30d, pushes30d };
}

/**
 * Exact commit count via `commits?per_page=1`: the `last` page number equals
 * the total. No Link header means 0 or 1 commits; 409 means an empty repo.
 */
export async function fetchCommitCount(client: GitHubClient, fullName: string): Promise<CommitInfo> {
  const key = `commits:${fullName}`;
  const hit = client.cache.fresh<CommitInfo>(key);
  if (hit) return hit;

  // The cache drops response headers, and the count lives in `Link`, so cache the derived number.
  const res = await client.get<unknown[]>(`/repos/${fullName}/commits?per_page=1`, {
    accept: [409],
    cache: false,
  });
  let info: CommitInfo;
  if (res.status === 409) info = { count: 0, exact: true };
  else {
    const last = parseLastPage(res.headers.get('link'));
    info = { count: last ?? res.data?.length ?? 0, exact: true };
  }
  client.cache.write(key, info, TTL.commits);
  return info;
}
