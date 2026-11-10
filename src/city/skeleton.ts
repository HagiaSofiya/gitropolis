import type { Repo, UserCity } from '../types';
import { layoutCity, type CityLayout } from './layout';

const SIZES = [120, 120, 3_000, 120, 40_000, 120, 500, 120, 2_000, 120];

/**
 * A made-up city of 36 repos in four districts, used as the loading skeleton.
 * It goes through the real layout code, so the skeleton is a genuine city shape
 * that the real buildings can rise out of.
 */
export function makeSkeletonCity(): UserCity {
  const repos: Repo[] = Array.from({ length: 36 }, (_, i) => ({
    id: -(i + 1),
    name: `skeleton-${i}`,
    fullName: `skeleton/${i}`,
    description: null,
    language: i < 16 ? 'a' : i < 26 ? 'b' : i < 32 ? 'c' : 'd',
    stars: 0,
    forks: 0,
    sizeKb: SIZES[(i * 7) % SIZES.length] ?? 120,
    archived: false,
    fork: false,
    pushedAt: '2000-01-01T00:00:00Z',
    createdAt: '2000-01-01T00:00:00Z',
    topics: [],
    htmlUrl: '',
  }));
  return {
    login: '',
    avatarUrl: null,
    totalRepos: repos.length,
    repos,
    commits: Object.fromEntries(repos.map((r, i) => [r.id, { count: ((i * 37) % 97) + 3, exact: false }])),
    activity: { events30d: 0, pushes30d: 0 },
    source: 'sample',
  };
}

let cached: CityLayout | null = null;

/** The skeleton layout, built once. */
export function skeletonLayout(): CityLayout {
  cached ??= layoutCity(makeSkeletonCity(), 0);
  return cached;
}
