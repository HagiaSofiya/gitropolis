/** Repos with no primary language share this district. */
export const OTHER_DISTRICT = 'Other';

export const MIN_FLOORS = 1.5;
export const MAX_FLOORS = 13;

/** Footprint buckets by repo size in KB: < 1 MB is 1x1, < 30 MB is 2x2, anything larger is 3x3. */
export const FOOTPRINT_2_KB = 1_000;
export const FOOTPRINT_3_KB = 30_000;

export const RECENT_PUSH_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Square footprint edge in tiles, bucketed from repo size. */
export function footprintFor(sizeKb: number): 1 | 2 | 3 {
  if (sizeKb >= FOOTPRINT_3_KB) return 3;
  if (sizeKb >= FOOTPRINT_2_KB) return 2;
  return 1;
}

/**
 * Building height in floors. Log scale so one giant repo cannot dwarf the rest:
 * the city's biggest repo gets MAX_FLOORS, a 1-commit repo gets close to MIN_FLOORS.
 */
export function floorsFor(commits: number, maxCommits: number): number {
  const top = Math.log(Math.max(1, maxCommits) + 1);
  const t = top === 0 ? 0 : Math.log(Math.max(0, commits) + 1) / top;
  return MIN_FLOORS + (MAX_FLOORS - MIN_FLOORS) * Math.min(1, Math.max(0, t));
}

/** Recently pushed repos get lit windows. */
export function isLit(pushedAt: string, now: number): boolean {
  const t = Date.parse(pushedAt);
  return Number.isFinite(t) && now - t <= RECENT_PUSH_DAYS * DAY_MS;
}
