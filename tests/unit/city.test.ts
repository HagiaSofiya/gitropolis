import { describe, expect, it } from 'vitest';
import { depthOrder, mustDrawBefore, project, unproject, type Footprint } from '../../src/city/iso';
import { layoutCity, type CityLayout } from '../../src/city/layout';
import { floorsFor, footprintFor, isLit, MAX_FLOORS, MIN_FLOORS } from '../../src/city/mapping';
import { assignLanguageColors, mix, NEUTRAL, PALETTE } from '../../src/city/palette';
import { fitCamera } from '../../src/render/camera';
import type { Repo, UserCity } from '../../src/types';

const NOW = Date.parse('2026-06-30T00:00:00Z');

function repo(id: number, over: Partial<Repo> = {}): Repo {
  return {
    id, name: `repo-${id}`, fullName: `u/repo-${id}`, description: null, language: 'TypeScript',
    stars: 0, forks: 0, sizeKb: 100, archived: false, fork: false,
    pushedAt: '2026-06-20T00:00:00Z', createdAt: '2025-01-01T00:00:00Z', topics: [], htmlUrl: '', ...over,
  };
}

function cityOf(repos: Repo[], commits: Record<number, number> = {}): UserCity {
  return {
    login: 'u', avatarUrl: null, totalRepos: repos.length, repos,
    commits: Object.fromEntries(repos.map((r) => [r.id, { count: commits[r.id] ?? 10, exact: true }])),
    activity: { events30d: 0, pushes30d: 0 }, source: 'sample',
  };
}

/** Small deterministic PRNG so the property-style tests are reproducible. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomRepos(n: number, seed: number): Repo[] {
  const r = rng(seed);
  const langs = ['TypeScript', 'Python', 'Go', 'Rust', null, 'Shell'];
  const sizes = [5, 80, 900, 1500, 12_000, 40_000, 2_000_000];
  return Array.from({ length: n }, (_, i) =>
    repo(i + 1, {
      language: langs[Math.floor(r() * langs.length)] ?? null,
      sizeKb: sizes[Math.floor(r() * sizes.length)] ?? 1,
      archived: r() < 0.1,
      pushedAt: new Date(NOW - r() * 400 * 86_400_000).toISOString(),
    }),
  );
}

const overlaps = (a: Footprint, b: Footprint): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

function expectValidDrawOrder(layout: CityLayout): void {
  const order = layout.buildings;
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      // Later in the array is drawn on top, so it must never be required to come first.
      expect(mustDrawBefore(order[j]!, order[i]!)).toBe(false);
    }
  }
}

describe('iso projection', () => {
  it('round-trips world -> screen -> world', () => {
    for (const [x, y, z] of [[0, 0, 0], [3, 7, 0], [12.5, 4.25, 36], [-2, 9, 100]] as const) {
      const p = project(x, y, z);
      const back = unproject(p.sx, p.sy, z);
      expect(back.x).toBeCloseTo(x, 9);
      expect(back.y).toBeCloseTo(y, 9);
    }
  });
  it('puts +x to the right-down and +y to the left-down', () => {
    expect(project(1, 0).sx).toBeGreaterThan(0);
    expect(project(0, 1).sx).toBeLessThan(0);
    expect(project(1, 0).sy).toBeGreaterThan(0);
    expect(project(0, 1).sy).toBeGreaterThan(0);
  });
});

describe('depthOrder', () => {
  it('draws a 3x3 before a 1x1 that sits in front of it in x (a plain corner-sum sort gets this wrong)', () => {
    const big = { x: 0, y: 0, w: 3, d: 3, id: 'big' };
    const small = { x: 3, y: 0, w: 1, d: 1, id: 'small' };
    expect(depthOrder([small, big]).map((b) => b.id)).toEqual(['big', 'small']);
  });
  it('orders a mixed 1x1 / 2x2 / 3x3 arrangement correctly in every pair', () => {
    const items = [
      { x: 0, y: 0, w: 3, d: 3 }, { x: 4, y: 0, w: 1, d: 1 }, { x: 4, y: 2, w: 2, d: 2 },
      { x: 0, y: 4, w: 1, d: 1 }, { x: 2, y: 4, w: 3, d: 3 }, { x: 6, y: 5, w: 1, d: 1 },
      { x: 0, y: 6, w: 2, d: 2 }, { x: 6, y: 0, w: 2, d: 2 },
    ];
    for (const shuffled of [items, [...items].reverse(), [...items].sort((a, b) => b.x - a.x)]) {
      const order = depthOrder(shuffled);
      expect(order).toHaveLength(items.length);
      for (let i = 0; i < order.length; i++)
        for (let j = i + 1; j < order.length; j++) expect(mustDrawBefore(order[j]!, order[i]!)).toBe(false);
    }
  });
  it('is stable for random packed cities of mixed sizes', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const layout = layoutCity(cityOf(randomRepos(150, seed)), NOW);
      expect(layout.buildings).toHaveLength(150);
      expectValidDrawOrder(layout);
    }
  });
});

describe('mapping', () => {
  it('buckets footprint by size', () => {
    expect([0, 999, 1000, 29_999, 30_000, 5_000_000].map(footprintFor)).toEqual([1, 1, 2, 2, 3, 3]);
  });
  it('maps commits to floors on a log scale within bounds', () => {
    expect(floorsFor(0, 1000)).toBeCloseTo(MIN_FLOORS, 9);
    expect(floorsFor(1000, 1000)).toBeCloseTo(MAX_FLOORS, 9);
    expect(floorsFor(5000, 1000)).toBe(MAX_FLOORS);
    // log scale: a 10x repo is nowhere near 10x as tall
    const mid = floorsFor(100, 65_000);
    expect(mid).toBeLessThan(floorsFor(65_000, 65_000) / 1.5);
    expect(floorsFor(10, 1000)).toBeLessThan(floorsFor(100, 1000));
  });
  it('handles a single-commit city without NaN', () => {
    expect(Number.isFinite(floorsFor(1, 1))).toBe(true);
    expect(Number.isFinite(floorsFor(0, 0))).toBe(true);
  });
  it('lights windows only for pushes in the last 30 days', () => {
    expect(isLit('2026-06-10T00:00:00Z', NOW)).toBe(true);
    expect(isLit('2026-05-31T00:00:00Z', NOW)).toBe(true);
    expect(isLit('2026-05-30T00:00:00Z', NOW)).toBe(false);
    expect(isLit('garbage', NOW)).toBe(false);
  });
});

describe('palette', () => {
  it('keeps known languages on fixed colours regardless of rank', () => {
    const a = assignLanguageColors(['Python', 'TypeScript']);
    const b = assignLanguageColors(['TypeScript', 'Python']);
    expect(a.get('TypeScript')).toBe(b.get('TypeScript'));
    expect(a.get('Python')).toBe(b.get('Python'));
  });
  it('gives unknown languages distinct unused colours, then neutral when exhausted', () => {
    const many = Array.from({ length: 30 }, (_, i) => `Lang${i}`);
    const colors = assignLanguageColors(many);
    const assigned = many.map((l) => colors.get(l));
    expect(new Set(assigned.filter((c) => c !== NEUTRAL)).size).toBe(PALETTE.length);
    expect(assigned.filter((c) => c === NEUTRAL).length).toBe(many.length - PALETTE.length);
  });
  it('mixes hex colours', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('layoutCity', () => {
  const repos = randomRepos(150, 7);
  const layout = layoutCity(cityOf(repos), NOW);

  it('places every repo exactly once, with no overlapping buildings', () => {
    expect(new Set(layout.buildings.map((b) => b.repoId)).size).toBe(150);
    for (let i = 0; i < layout.buildings.length; i++)
      for (let j = i + 1; j < layout.buildings.length; j++)
        expect(overlaps(layout.buildings[i]!, layout.buildings[j]!)).toBe(false);
  });
  it('keeps buildings inside their district and districts apart and inside the city', () => {
    for (const b of layout.buildings) {
      const d = layout.districts.find((x) => x.name === b.district)!;
      expect(b.x).toBeGreaterThanOrEqual(d.x);
      expect(b.y).toBeGreaterThanOrEqual(d.y);
      expect(b.x + b.w).toBeLessThanOrEqual(d.x + d.w);
      expect(b.y + b.d).toBeLessThanOrEqual(d.y + d.d);
    }
    for (const d of layout.districts) {
      expect(d.x + d.w).toBeLessThanOrEqual(layout.bounds.w);
      expect(d.y + d.d).toBeLessThanOrEqual(layout.bounds.d);
    }
    for (let i = 0; i < layout.districts.length; i++)
      for (let j = i + 1; j < layout.districts.length; j++)
        expect(overlaps(layout.districts[i]!, layout.districts[j]!)).toBe(false);
  });
  it('leaves at least a road width between districts', () => {
    const grown = layout.districts.map((d) => ({ ...d, x: d.x - 1, y: d.y - 1, w: d.w + 2, d: d.d + 2 }));
    for (let i = 0; i < grown.length; i++)
      for (let j = i + 1; j < grown.length; j++) expect(overlaps(grown[i]!, grown[j]!)).toBe(false);
  });
  it('is deterministic and independent of input order', () => {
    const again = layoutCity(cityOf([...repos].reverse()), NOW);
    expect(again.buildings).toEqual(layout.buildings);
    expect(again.districts).toEqual(layout.districts);
  });
  it('does not move buildings when commit counts change (only heights)', () => {
    const a = layoutCity(cityOf(repos), NOW);
    const b = layoutCity(cityOf(repos, { 1: 50_000, 2: 3 }), NOW);
    const pos = (l: CityLayout) => new Map(l.buildings.map((x) => [x.repoId, [x.x, x.y]]));
    expect(pos(b)).toEqual(pos(a));
  });
  it('groups by language, biggest district first and Other last', () => {
    expect(layout.districts.at(-1)?.name).toBe('Other');
    const counts = layout.districts.filter((d) => d.name !== 'Other').map((d) => d.count);
    expect(counts).toEqual([...counts].sort((x, y) => y - x));
  });
  it('flags archived and recently pushed repos', () => {
    const l = layoutCity(
      cityOf([repo(1, { archived: true }), repo(2, { pushedAt: '2020-01-01T00:00:00Z' })]),
      NOW,
    );
    expect(l.buildings.find((b) => b.repoId === 1)?.archived).toBe(true);
    expect(l.buildings.find((b) => b.repoId === 1)?.lit).toBe(true);
    expect(l.buildings.find((b) => b.repoId === 2)?.lit).toBe(false);
  });
  it('handles empty and single-repo cities', () => {
    const empty = layoutCity(cityOf([]), NOW);
    expect(empty.buildings).toEqual([]);
    expect(empty.bounds.w).toBeGreaterThan(0);
    expect(layoutCity(cityOf([repo(1)]), NOW).buildings).toHaveLength(1);
  });
  it('handles 1,000 repos without overlaps or order violations', () => {
    const big = layoutCity(cityOf(randomRepos(1000, 3)), NOW);
    expect(big.buildings).toHaveLength(1000);
    expectValidDrawOrder(big);
  });
});

describe('fitCamera', () => {
  it('centres the city and fits it inside the viewport with padding', () => {
    const layout = layoutCity(cityOf(randomRepos(60, 5)), NOW);
    const vw = 900;
    const vh = 600;
    const cam = fitCamera(layout, vw, vh, 40);
    expect(cam.zoom).toBeGreaterThan(0);
    for (const [x, y] of [[0, 0], [layout.bounds.w, 0], [0, layout.bounds.d], [layout.bounds.w, layout.bounds.d]] as const) {
      const p = project(x, y);
      const vx = (p.sx - cam.x) * cam.zoom + vw / 2;
      const vy = (p.sy - cam.y) * cam.zoom + vh / 2;
      expect(vx).toBeGreaterThanOrEqual(39);
      expect(vx).toBeLessThanOrEqual(vw - 39);
      expect(vy).toBeGreaterThanOrEqual(39);
      expect(vy).toBeLessThanOrEqual(vh - 39);
    }
  });
});
