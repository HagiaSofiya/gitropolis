import type { CommitInfo, Quota, UserCity } from '../types';
import { estimateCommits } from '../city/estimate';
import { exactCountBudget, selectExactRepos } from './budget';
import { fetchActivity, fetchCommitCount, fetchRepos, fetchUser } from './fetchers';
import { GitHubError, type GitHubClient } from './github';

export interface LoadUpdate {
  city: UserCity;
  /** Shown to the user when we degrade (e.g. rate limited mid-load). */
  notice: string | null;
  /** Exact commit lookups finished / planned. */
  progress: { done: number; total: number };
}

export interface LoadDeps {
  client: GitHubClient;
  /** Latest known quota, updated by the client on every response. */
  getQuota: () => Quota | null;
  includeForks: boolean;
  onUpdate: (update: LoadUpdate) => void;
  signal?: AbortSignal;
}

const CONCURRENCY = 4;
const UNKNOWN_QUOTA_ASSUMPTION = 60;

/**
 * Progressive load: user, repos and activity first (every repo gets an
 * estimated commit count), then exact counts stream in for as many of the
 * most recently pushed repos as the quota allows. Each step calls `onUpdate`.
 */
export async function loadUser(login: string, deps: LoadDeps): Promise<LoadUpdate> {
  const { client, getQuota, includeForks, onUpdate, signal } = deps;

  const user = await fetchUser(client, login);
  const [{ repos }, activity] = await Promise.all([
    fetchRepos(client, login, { includeForks }),
    fetchActivity(client, login, Date.now(), user.isOrg),
  ]);

  const commits: Record<number, CommitInfo> = {};
  for (const r of repos) commits[r.id] = { count: estimateCommits(r), exact: false };

  const city: UserCity = {
    login: user.login,
    avatarUrl: user.avatarUrl,
    totalRepos: user.publicRepos,
    repos,
    commits,
    activity,
    source: 'live',
  };

  const remaining = getQuota()?.remaining ?? UNKNOWN_QUOTA_ASSUMPTION;
  // The user/repos/events calls are already spent and reflected in `remaining`,
  // so only the safety margin is held back.
  const budget = exactCountBudget(remaining);
  const targets = selectExactRepos(repos, budget);

  let notice: string | null = null;
  let done = 0;
  const emit = (): LoadUpdate => {
    const update: LoadUpdate = { city: { ...city, commits: { ...commits } }, notice, progress: { done, total: targets.length } };
    onUpdate(update);
    return update;
  };
  let last = emit();

  if (targets.length < repos.filter((r) => !r.fork).length) {
    notice = 'Commit counts for older repos are estimated to stay inside the GitHub rate limit.';
    last = emit();
  }

  let next = 0;
  let stopped = false;
  const worker = async (): Promise<void> => {
    while (!stopped && !signal?.aborted) {
      const repo = targets[next++];
      if (!repo) return;
      try {
        commits[repo.id] = await fetchCommitCount(client, repo.fullName);
        done++;
        last = emit();
      } catch (err) {
        if (err instanceof GitHubError && err.kind === 'rate-limited') {
          stopped = true;
          const when = err.resetAt ? ` Resets at ${new Date(err.resetAt).toLocaleTimeString()}.` : '';
          notice = `GitHub rate limit reached; remaining counts are estimated.${when}`;
          last = emit();
          return;
        }
        // One repo failing should not sink the city; keep its estimate.
        done++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
  return last;
}
