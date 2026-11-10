import { describe, expect, it } from 'vitest';
import { FLOOR_PX, project } from '../../src/city/iso';
import { layoutCity, type Building } from '../../src/city/layout';
import {
  clampCenter, layoutScreenBox, moveCamera, stepCamera, zoomAt, MAX_ZOOM, minZoomFor, type Camera,
} from '../../src/render/camera';
import { buildingSilhouette, hitTest } from '../../src/render/hitTest';
import type { Repo, UserCity } from '../../src/types';

const VW = 1000;
const VH = 600;

const toWorldScreen = (cam: Camera, px: number, py: number) => ({
  sx: (px - VW / 2) / cam.zoom + cam.x,
  sy: (py - VH / 2) / cam.zoom + cam.y,
});

describe('zoomAt', () => {
  const cam: Camera = { x: 120, y: -40, zoom: 0.8 };
  it('keeps the point under the cursor fixed', () => {
    for (const [px, py] of [[500, 300], [10, 590], [900, 40]] as const) {
      const before = toWorldScreen(cam, px, py);
      const next = zoomAt(cam, 1.7, px, py, VW, VH, 0.1);
      const after = toWorldScreen(next, px, py);
      expect(after.sx).toBeCloseTo(before.sx, 9);
      expect(after.sy).toBeCloseTo(before.sy, 9);
      expect(next.zoom).toBeCloseTo(0.8 * 1.7, 9);
    }
  });
  it('zooming in then out by the same factor round-trips', () => {
    const there = zoomAt(cam, 2, 300, 200, VW, VH, 0.1);
    const back = zoomAt(there, 0.5, 300, 200, VW, VH, 0.1);
    expect(back.x).toBeCloseTo(cam.x, 9);
    expect(back.y).toBeCloseTo(cam.y, 9);
    expect(back.zoom).toBeCloseTo(cam.zoom, 9);
  });
  it('clamps zoom to the limits', () => {
    expect(zoomAt(cam, 100, 0, 0, VW, VH, 0.2).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(cam, 0.001, 0, 0, VW, VH, 0.2).zoom).toBe(0.2);
  });
  it('minZoomFor allows zooming out to half the fit and never to zero', () => {
    expect(minZoomFor(0.6)).toBeCloseTo(0.3, 9);
    expect(minZoomFor(0)).toBeGreaterThan(0);
  });
});

describe('moveCamera / clampCenter', () => {
  it('moves by screen pixels regardless of zoom', () => {
    const next = moveCamera({ x: 0, y: 0, zoom: 2 }, 100, -50);
    expect(next).toEqual({ x: 50, y: -25, zoom: 2 });
  });
  it('keeps the centre inside the box', () => {
    const box = { minX: -100, maxX: 100, minY: 0, maxY: 80 };
    expect(clampCenter({ x: 500, y: -300, zoom: 1 }, box)).toEqual({ x: 100, y: 0, zoom: 1 });
    expect(clampCenter({ x: 10, y: 20, zoom: 3 }, box)).toEqual({ x: 10, y: 20, zoom: 3 });
  });
});

describe('stepCamera', () => {
  const start: Camera = { x: 0, y: 0, zoom: 1 };
  const goal: Camera = { x: 200, y: -100, zoom: 2 };
  it('converges monotonically and settles exactly on the target', () => {
    let cam = start;
    let prev = Infinity;
    let settled = false;
    for (let i = 0; i < 600 && !settled; i++) {
      const r = stepCamera(cam, goal, 1 / 60);
      const dist = Math.abs(goal.x - r.cam.x);
      expect(dist).toBeLessThanOrEqual(prev);
      prev = dist;
      cam = r.cam;
      settled = r.settled;
    }
    expect(settled).toBe(true);
    expect(cam).toEqual(goal);
  });
  it('is frame-rate independent: one 100ms step equals six ~16.7ms steps', () => {
    const one = stepCamera(start, goal, 0.1).cam;
    let many = start;
    for (let i = 0; i < 6; i++) many = stepCamera(many, goal, 0.1 / 6).cam;
    expect(many.x).toBeCloseTo(one.x, 6);
    expect(many.zoom).toBeCloseTo(one.zoom, 6);
  });
  it('eases zoom in log space (halfway is the geometric mean)', () => {
    const r = stepCamera({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0, zoom: 4 }, Math.log(2) / 12);
    expect(r.cam.zoom).toBeCloseTo(2, 6);
  });
});

function repo(id: number, sizeKb: number): Repo {
  return {
    id, name: `r${id}`, fullName: `u/r${id}`, description: null, language: 'Go', stars: 0, forks: 0, sizeKb,
    archived: false, fork: false, pushedAt: '2026-06-01T00:00:00Z', createdAt: '2025-01-01T00:00:00Z', topics: [], htmlUrl: '',
  };
}

function cityOf(repos: Repo[], commits: Record<number, number>): UserCity {
  return {
    login: 'u', avatarUrl: null, totalRepos: repos.length, repos,
    commits: Object.fromEntries(repos.map((r) => [r.id, { count: commits[r.id] ?? 5, exact: true }])),
    activity: { events30d: 0, pushes30d: 0 }, source: 'sample',
  };
}

const NOW = Date.parse('2026-06-30T00:00:00Z');

describe('hitTest', () => {
  const layout = layoutCity(
    cityOf([repo(1, 50_000), repo(2, 100), repo(3, 2_000), repo(4, 100), repo(5, 100)], { 1: 4000, 2: 20, 3: 300 }),
    NOW,
  );

  const centre = (b: Building) => project(b.x + b.w / 2, b.y + b.d / 2, (b.floors * FLOOR_PX) / 2);

  it('finds every building from its own centre', () => {
    for (const b of layout.buildings) {
      expect(hitTest(layout.buildings, centre(b).sx, centre(b).sy)?.repoId).toBe(b.repoId);
    }
  });
  it('misses empty ground, sky, and just outside the silhouette', () => {
    expect(hitTest(layout.buildings, -5000, -5000)).toBeNull();
    const b = layout.buildings[0]!;
    const poly = buildingSilhouette(b);
    const top = poly.reduce((m, p) => Math.min(m, p.y), Infinity);
    expect(hitTest(layout.buildings, centre(b).sx, top - 4)).toBeNull();
  });
  it('prefers the building in front where silhouettes overlap', () => {
    // Every building must win at the points of its own silhouette that no later (front) building covers.
    const order = layout.buildings;
    let checked = 0;
    for (let i = 0; i < order.length; i++) {
      const b = order[i]!;
      const poly = buildingSilhouette(b);
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
      const winner = hitTest(order, cx, cy)!;
      const winnerIdx = order.findIndex((o) => o.repoId === winner.repoId);
      expect(winnerIdx).toBeGreaterThanOrEqual(i); // never a building drawn behind it
      checked++;
    }
    expect(checked).toBe(order.length);
  });
});

describe('layoutScreenBox', () => {
  it('contains the projected ground corners', () => {
    const layout = layoutCity(cityOf([repo(1, 10), repo(2, 10)], {}), NOW);
    const box = layoutScreenBox(layout);
    for (const [x, y] of [[0, 0], [layout.bounds.w, 0], [0, layout.bounds.d], [layout.bounds.w, layout.bounds.d]] as const) {
      const p = project(x, y);
      expect(p.sx).toBeGreaterThanOrEqual(box.minX);
      expect(p.sx).toBeLessThanOrEqual(box.maxX);
      expect(p.sy).toBeGreaterThanOrEqual(box.minY);
      expect(p.sy).toBeLessThanOrEqual(box.maxY);
    }
  });
});
