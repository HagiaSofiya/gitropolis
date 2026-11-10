/**
 * Extract the page number of `rel="last"` from a GitHub `Link` header.
 * With `per_page=1` that number is the total item count.
 * Returns null when there is no `last` relation (single page).
 */
export function parseLastPage(link: string | null | undefined): number | null {
  if (!link) return null;
  for (const part of link.split(',')) {
    if (!/rel="last"/.test(part)) continue;
    const url = /<([^>]+)>/.exec(part)?.[1];
    if (!url) continue;
    try {
      const page = new URL(url).searchParams.get('page');
      const n = page === null ? NaN : Number.parseInt(page, 10);
      if (Number.isFinite(n) && n > 0) return n;
    } catch {
      // malformed URL: ignore this part
    }
  }
  return null;
}
