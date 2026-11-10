import { FLOOR_PX, project } from '../city/iso';
import type { Building } from '../city/layout';
import { buildingScreenBox } from './buildings';

export interface Pt {
  x: number;
  y: number;
}

/**
 * The building's on-screen silhouette. Left face, right face and roof together
 * form a convex hexagon: left, front, right (at ground), then up to the roof.
 */
export function buildingSilhouette(b: Building): Pt[] {
  const h = b.floors * FLOOR_PX;
  const L = project(b.x, b.y + b.d);
  const F = project(b.x + b.w, b.y + b.d);
  const R = project(b.x + b.w, b.y);
  const T = project(b.x, b.y);
  return [
    { x: L.sx, y: L.sy },
    { x: F.sx, y: F.sy },
    { x: R.sx, y: R.sy },
    { x: R.sx, y: R.sy - h },
    { x: T.sx, y: T.sy - h },
    { x: L.sx, y: L.sy - h },
  ];
}

function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * The building under an iso-screen point, or null. `buildings` must be in draw
 * order (back to front); walking it in reverse means the building on top wins
 * where silhouettes overlap, matching what the user sees.
 */
export function hitTest(buildings: readonly Building[], sx: number, sy: number): Building | null {
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i]!;
    const box = buildingScreenBox(b);
    if (sx < box.minX || sx > box.maxX || sy < box.minY || sy > box.maxY) continue;
    if (inside(buildingSilhouette(b), sx, sy)) return b;
  }
  return null;
}
