/** Isometric (2:1 dimetric) projection constants, in CSS pixels at zoom 1. */
export const TILE_W = 64;
export const TILE_H = 32;
export const FLOOR_PX = 12;

export interface Point {
  sx: number;
  sy: number;
}

/** World tile coords (+ height in px) to screen. The viewer looks from the +x,+y corner. */
export function project(x: number, y: number, z = 0): Point {
  return { sx: ((x - y) * TILE_W) / 2, sy: ((x + y) * TILE_H) / 2 - z };
}

/** Inverse of `project` for a point at height z. */
export function unproject(sx: number, sy: number, z = 0): { x: number; y: number } {
  const a = (2 * sx) / TILE_W; // x - y
  const b = (2 * (sy + z)) / TILE_H; // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export interface Footprint {
  x: number;
  y: number;
  w: number;
  d: number;
}

/**
 * True when `a` must be drawn before `b` so that `b` can overlap it correctly.
 * `a` is behind `b` if it lies fully before it along x or along y. The
 * anti-diagonal case (before in x, after in y) is excluded: those two never
 * overlap on screen, so no ordering is needed, and including it can create cycles.
 */
export function mustDrawBefore(a: Footprint, b: Footprint): boolean {
  const beforeX = a.x + a.w <= b.x;
  const beforeY = a.y + a.d <= b.y;
  const afterX = b.x + b.w <= a.x;
  const afterY = b.y + b.d <= a.y;
  return (beforeX && !afterY) || (beforeY && !afterX);
}

/**
 * Painter's-algorithm order (back to front) for non-overlapping footprints of
 * any size. A plain sort on a corner key misorders e.g. a 3x3 beside a 1x1, so
 * this builds the "must draw first" graph and topologically sorts it, breaking
 * ties by back corner. If the graph were ever cyclic the remainder is appended
 * in tie-break order rather than dropped.
 */
export function depthOrder<T extends Footprint>(items: readonly T[]): T[] {
  const n = items.length;
  const out: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j && mustDrawBefore(items[i]!, items[j]!)) {
        out[i]!.push(j);
        indeg[j]!++;
      }
    }
  }
  const key = (i: number): number => items[i]!.x + items[i]!.y;
  const byKey = (a: number, b: number): number => key(a) - key(b) || items[a]!.x - items[b]!.x || a - b;

  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (indeg[i] === 0) ready.push(i);
  const done = new Array<boolean>(n).fill(false);
  const result: T[] = [];
  while (ready.length > 0) {
    ready.sort(byKey);
    const i = ready.shift()!;
    done[i] = true;
    result.push(items[i]!);
    for (const j of out[i]!) if (--indeg[j]! === 0) ready.push(j);
  }
  if (result.length < n) {
    const rest: number[] = [];
    for (let i = 0; i < n; i++) if (!done[i]) rest.push(i);
    rest.sort(byKey);
    for (const i of rest) result.push(items[i]!);
  }
  return result;
}
