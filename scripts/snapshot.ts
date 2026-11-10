/**
 * Regenerate the bundled sample cities in public/samples/.
 *
 *   pnpm snapshot garrytan poteto yetone
 *
 * Set GITHUB_TOKEN to get exact commit counts for every repo; without it the
 * 60 requests/hour limit leaves most counts estimated (marked exact:false).
 * The token is only sent to api.github.com by GitHubClient.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { Cache } from '../src/data/cache';
import { GitHubClient } from '../src/data/github';
import { loadUser } from '../src/data/loadUser';
import type { Quota } from '../src/types';

const logins = process.argv.slice(2);
if (logins.length === 0) {
  console.error('usage: pnpm snapshot <login> [login...]');
  process.exit(1);
}

const token = process.env['GITHUB_TOKEN'] || null;
const quota: { current: Quota | null } = { current: null };
const client = new GitHubClient({
  cache: new Cache(null),
  getToken: () => token,
  onQuota: (q) => {
    quota.current = q;
  },
});

await mkdir('public/samples', { recursive: true });
for (const login of logins) {
  const final = await loadUser(login, {
    client,
    getQuota: () => quota.current,
    includeForks: false,
    onUpdate: () => {},
  });
  const exact = Object.values(final.city.commits).filter((c) => c.exact).length;
  const file = `public/samples/${final.city.login.toLowerCase()}.json`;
  await writeFile(file, JSON.stringify({ ...final.city, source: 'sample' }) + '\n');
  console.log(
    `${final.city.login}: ${final.city.repos.length}/${final.city.totalRepos} repos, ` +
      `${exact} exact counts, quota left ${quota.current?.remaining ?? '?'} → ${file}`,
  );
}
