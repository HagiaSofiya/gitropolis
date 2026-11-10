import type { Repo } from '../types';

/** Spare calls left untouched so the user keeps some quota for other things. */
const SAFETY_MARGIN = 2;

/** Max pages of public events fetched (GitHub only exposes 300 events anyway). */
export const MAX_EVENT_PAGES = 3;

/** Calls needed before any per-repo lookup: user + repo pages + event pages. For pre-flight checks. */
export function reservedCalls(repoPages: number, eventPages: number = MAX_EVENT_PAGES): number {
  return 1 + repoPages + eventPages;
}

/** How many exact commit-count calls we can afford, given quota left after any reserved calls. */
export function exactCountBudget(remaining: number, reserved: number = 0): number {
  return Math.max(0, remaining - reserved - SAFETY_MARGIN);
}

/**
 * Pick the repos that get an exact commit count: most recently pushed first,
 * never forks (their commits endpoint returns upstream history).
 */
export function selectExactRepos(repos: readonly Repo[], budget: number): Repo[] {
  return repos
    .filter((r) => !r.fork)
    .slice()
    .sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt))
    .slice(0, Math.max(0, budget));
}
