import { useQuota } from '../data/session';

export function QuotaBadge() {
  const quota = useQuota();
  if (!quota) return <span className="quota" title="No request made yet, or everything came from cache.">API: cached</span>;
  const low = quota.remaining <= Math.max(5, quota.limit * 0.1);
  const reset = new Date(quota.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <span className={`quota${low ? ' quota--low' : ''}`} title={`GitHub API requests left this hour. Resets at ${reset}.`}>
      API: {quota.remaining.toLocaleString()}/{quota.limit.toLocaleString()}
    </span>
  );
}
