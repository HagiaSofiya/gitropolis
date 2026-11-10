import { FLOOR_PX, project, TILE_H, TILE_W } from '../city/iso';
import type { Building } from '../city/layout';
import { darken, desaturate, lighten, mix } from '../city/palette';
import type { Theme } from './theme';

interface Faces {
  top: string;
  left: string;
  right: string;
  edge: string;
}

/** 0 = normal, 1 = hovered or keyboard-focused, 2 = selected. */
export type HighlightState = 0 | 1 | 2;

const faceCache = new Map<string, Faces>();
const LIFT: Record<HighlightState, number> = { 0: 0, 1: 0.14, 2: 0.2 };

/** Face colours depend on the theme (weather and night tint the whole scene), so the theme is part of the key. */
function facesFor(color: string, archived: boolean, state: HighlightState, theme: Theme): Faces {
  const key = `${theme.key}|${color}${archived ? '!' : ''}${state}`;
  let f = faceCache.get(key);
  if (!f) {
    const lit = mix(archived ? darken(desaturate(color, 0.65), 0.1) : color, theme.tint, theme.tintAmount);
    const base = lighten(lit, LIFT[state]);
    f = { top: lighten(base, 0.22), left: darken(base, 0.1), right: darken(base, 0.34), edge: lighten(base, 0.4) };
    faceCache.set(key, f);
  }
  return f;
}

/** Cheap deterministic hash to [0,1), so the same window is lit on every frame. */
function hash01(a: number, b: number, c: number, d: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2246822519 + d * 3266489917) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const WINDOWS_PER_TILE = 2;
const LIT_FRACTION = 0.55;

interface WindowPaths {
  dark: Path2D;
  lit: Path2D;
}

/**
 * Window geometry lives in unit (tile, floor) face space and never changes for
 * a building, so it is built once and reused every frame. Building objects are
 * replaced when the layout updates, which drops their entry automatically.
 */
const windowCache = new WeakMap<Building, [WindowPaths, WindowPaths]>();

function buildWindows(b: Building, face: 0 | 1, tiles: number, rows: number): WindowPaths {
  const dark = new Path2D();
  const lit = new Path2D();
  for (let c = 0; c < tiles * WINDOWS_PER_TILE; c++) {
    for (let r = 0; r < rows; r++) {
      const target = b.lit && hash01(b.repoId, face, c, r) < LIT_FRACTION ? lit : dark;
      target.rect(c / WINDOWS_PER_TILE + 0.12, r + 0.28, 0.26, 0.46);
    }
  }
  return { dark, lit };
}

function windowsFor(b: Building): [WindowPaths, WindowPaths] {
  let w = windowCache.get(b);
  if (!w) {
    const rows = Math.floor(b.floors);
    w = [buildWindows(b, 0, b.w, rows), buildWindows(b, 1, b.d, rows)];
    windowCache.set(b, w);
  }
  return w;
}

/** Maps unit (tile, floor) space onto a vertical face and fills its windows. */
function drawWindows(
  ctx: CanvasRenderingContext2D,
  paths: WindowPaths,
  theme: Theme,
  originX: number,
  originY: number,
  slopeY: number,
): void {
  ctx.save();
  ctx.transform(TILE_W / 2, slopeY, 0, -FLOOR_PX, originX, originY);
  ctx.fillStyle = theme.windowDark;
  ctx.fill(paths.dark);
  ctx.fillStyle = theme.windowLit;
  ctx.globalAlpha = 0.35 + 0.65 * theme.litStrength;
  ctx.fill(paths.lit);
  if (theme.litStrength > 0.8) {
    // After dark the lit windows bloom slightly.
    ctx.strokeStyle = theme.windowLit;
    ctx.lineWidth = 0.16;
    ctx.globalAlpha = 0.3;
    ctx.stroke(paths.lit);
  }
  ctx.restore();
}

/** Under-construction look: hazard stripes across the roof. */
function drawConstruction(ctx: CanvasRenderingContext2D, top: Path2D, b: Building, H: number): void {
  const a = project(b.x, b.y, H);
  const c = project(b.x + b.w, b.y + b.d, H);
  ctx.save();
  ctx.clip(top);
  ctx.strokeStyle = 'rgba(236, 196, 72, 0.85)';
  ctx.lineWidth = 2;
  const minX = project(b.x, b.y + b.d).sx - 2;
  const maxX = project(b.x + b.w, b.y).sx + 2;
  const height = c.sy - a.sy + TILE_H;
  for (let x = minX - height; x < maxX; x += 7) {
    ctx.beginPath();
    ctx.moveTo(x, c.sy + TILE_H / 2);
    ctx.lineTo(x + height, a.sy - TILE_H / 2);
    ctx.stroke();
  }
  ctx.restore();
}

export interface DrawOptions {
  state?: HighlightState;
  /** Displayed height in floors; defaults to the building's own. Lower while it is rising. */
  floors?: number;
  /** Loading skeleton: faint, window-less massing. The caller sets globalAlpha for the pulse. */
  ghost?: boolean;
}

/** Draws one building at its world position; the caller applies the camera transform. */
export function drawBuilding(ctx: CanvasRenderingContext2D, b: Building, theme: Theme, opts: DrawOptions = {}): void {
  const state = opts.state ?? 0;
  const floors = opts.floors ?? b.floors;
  if (floors <= 0.02) return;
  const H = floors * FLOOR_PX;
  const f = opts.ghost ? facesFor(theme.ghost, false, 0, theme) : facesFor(b.color, b.archived, state, theme);

  const L = project(b.x, b.y + b.d);
  const F = project(b.x + b.w, b.y + b.d);
  const R = project(b.x + b.w, b.y);
  const T = project(b.x, b.y);

  // Left face (the y+d plane), then right face (the x+w plane).
  const left = new Path2D();
  left.moveTo(L.sx, L.sy);
  left.lineTo(F.sx, F.sy);
  left.lineTo(F.sx, F.sy - H);
  left.lineTo(L.sx, L.sy - H);
  left.closePath();
  const right = new Path2D();
  right.moveTo(F.sx, F.sy);
  right.lineTo(R.sx, R.sy);
  right.lineTo(R.sx, R.sy - H);
  right.lineTo(F.sx, F.sy - H);
  right.closePath();
  ctx.fillStyle = f.left;
  ctx.fill(left);
  ctx.fillStyle = f.right;
  ctx.fill(right);

  if (!opts.ghost) {
    const [wl, wr] = windowsFor(b);
    // While rising, only the part of the window grid inside the face may show.
    const clipped = floors < b.floors - 1e-6;
    if (clipped) {
      ctx.save();
      ctx.clip(left);
    }
    drawWindows(ctx, wl, theme, L.sx, L.sy, TILE_H / 2);
    if (clipped) {
      ctx.restore();
      ctx.save();
      ctx.clip(right);
    }
    drawWindows(ctx, wr, theme, F.sx, F.sy, -TILE_H / 2);
    if (clipped) ctx.restore();
  }

  const top = new Path2D();
  top.moveTo(T.sx, T.sy - H);
  top.lineTo(R.sx, R.sy - H);
  top.lineTo(F.sx, F.sy - H);
  top.lineTo(L.sx, L.sy - H);
  top.closePath();
  ctx.fillStyle = f.top;
  ctx.fill(top);
  if (b.archived && !opts.ghost) drawConstruction(ctx, top, b, H);
  ctx.strokeStyle = f.edge;
  ctx.lineWidth = 0.8;
  ctx.stroke(top);

  if (state > 0 && !opts.ghost) {
    // Outline the whole silhouette so the building reads even when partly hidden behind others.
    ctx.save();
    ctx.strokeStyle = state === 2 ? '#ffd166' : '#ffffff';
    ctx.lineWidth = state === 2 ? 2.5 : 2;
    ctx.lineJoin = 'round';
    if (state === 2) {
      ctx.shadowColor = 'rgba(255, 209, 102, 0.9)';
      ctx.shadowBlur = 14;
    }
    ctx.beginPath();
    ctx.moveTo(L.sx, L.sy);
    ctx.lineTo(F.sx, F.sy);
    ctx.lineTo(R.sx, R.sy);
    ctx.lineTo(R.sx, R.sy - H);
    ctx.lineTo(T.sx, T.sy - H);
    ctx.lineTo(L.sx, L.sy - H);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

/** Axis-aligned screen bounds of a building at its final height, for viewport culling. */
export function buildingScreenBox(b: Building): { minX: number; maxX: number; minY: number; maxY: number } {
  return {
    minX: project(b.x, b.y + b.d).sx,
    maxX: project(b.x + b.w, b.y).sx,
    minY: project(b.x, b.y).sy - b.floors * FLOOR_PX,
    maxY: project(b.x + b.w, b.y + b.d).sy,
  };
}
