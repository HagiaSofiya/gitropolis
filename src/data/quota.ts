import type { Quota } from '../types';

/** Read GitHub's `x-ratelimit-*` headers. Returns null if they are absent. */
export function parseQuota(headers: Pick<Headers, 'get'>): Quota | null {
  const remaining = Number.parseInt(headers.get('x-ratelimit-remaining') ?? '', 10);
  const limit = Number.parseInt(headers.get('x-ratelimit-limit') ?? '', 10);
  const reset = Number.parseInt(headers.get('x-ratelimit-reset') ?? '', 10);
  if (![remaining, limit, reset].every(Number.isFinite)) return null;
  return { remaining, limit, resetAt: reset * 1000 };
}
