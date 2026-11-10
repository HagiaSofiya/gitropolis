import type { Repo } from '../types';

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Rough commit count when we cannot afford an exact lookup. Bigger, more
 * starred and longer-lived repos tend to have more commits. Deterministic and
 * always at least 1.
 */
export function estimateCommits(repo: Pick<Repo, 'sizeKb' | 'stars' | 'createdAt' | 'pushedAt'>): number {
  const spanMonths = Math.max(
    0,
    (Date.parse(repo.pushedAt) - Date.parse(repo.createdAt)) / MONTH_MS,
  );
  const fromSize = Math.sqrt(Math.max(0, repo.sizeKb)) * 1.5;
  const fromStars = Math.pow(Math.max(0, repo.stars), 0.6) * 2;
  const fromAge = Math.min(spanMonths, 60) * 1.2;
  return Math.max(1, Math.round(3 + fromSize + fromStars + fromAge));
}
