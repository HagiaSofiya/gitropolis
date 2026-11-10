import { FLOOR_PX, project } from '../city/iso';
import type { CityLayout } from '../city/layout';

/**
 * View state. `x`,`y` is the iso-screen point (the output of `project`) shown at
 * the viewport centre; `zoom` scales it.
 */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

const MAX_FIT_ZOOM = 1.6;
/** Room for the ground slab under the city, in px at zoom 1. */
export const SLAB_PX = 14;

/** Iso-screen bounding box of a layout, including the tallest possible roof and the ground slab. */
export function layoutScreenBox(layout: Pick<CityLayout, 'bounds' | 'maxFloors'>) {
  const { w, d } = layout.bounds;
  const tall = layout.maxFloors * FLOOR_PX;
  const minX = project(0, d).sx;
  const maxX = project(w, 0).sx;
  const minY = project(0, 0).sy - tall;
  const maxY = project(w, d).sy + SLAB_PX;
  return { minX, maxX, minY, maxY };
}

/** Camera that centres the whole city in the viewport with `pad` CSS px of breathing room. */
export function fitCamera(
  layout: Pick<CityLayout, 'bounds' | 'maxFloors'>,
  vw: number,
  vh: number,
  pad: number,
): Camera {
  const box = layoutScreenBox(layout);
  const bw = box.maxX - box.minX;
  const bh = box.maxY - box.minY;
  const zoom = Math.max(
    0.05,
    Math.min(MAX_FIT_ZOOM, (vw - 2 * pad) / bw, (vh - 2 * pad) / bh),
  );
  return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2, zoom };
}

export const MAX_ZOOM = 4;

/** Zoom out to half of the fitted zoom at most; further out is just empty sky. */
export const minZoomFor = (fitZoom: number): number => Math.max(0.05, fitZoom * 0.5);

export interface ScreenBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Moves the camera centre by a screen-pixel delta (positive dx looks further right). */
export function moveCamera(cam: Camera, dx: number, dy: number): Camera {
  return { x: cam.x + dx / cam.zoom, y: cam.y + dy / cam.zoom, zoom: cam.zoom };
}

/**
 * Zooms by `factor` while keeping the world point under viewport pixel (px, py)
 * fixed, so the wheel zooms towards the cursor and pinch zooms between fingers.
 */
export function zoomAt(
  cam: Camera,
  factor: number,
  px: number,
  py: number,
  vw: number,
  vh: number,
  minZoom: number,
  maxZoom: number = MAX_ZOOM,
): Camera {
  const zoom = Math.min(maxZoom, Math.max(minZoom, cam.zoom * factor));
  const wx = (px - vw / 2) / cam.zoom + cam.x;
  const wy = (py - vh / 2) / cam.zoom + cam.y;
  return { x: wx - (px - vw / 2) / zoom, y: wy - (py - vh / 2) / zoom, zoom };
}

/** Keeps the viewport centre inside the city's screen box so the city can never be panned out of sight. */
export function clampCenter(cam: Camera, box: ScreenBox): Camera {
  return {
    x: Math.min(box.maxX, Math.max(box.minX, cam.x)),
    y: Math.min(box.maxY, Math.max(box.minY, cam.y)),
    zoom: cam.zoom,
  };
}

const EASE_RATE = 12;

/**
 * One easing step towards `target`. Exponential smoothing, frame-rate
 * independent; zoom eases in log space so zooming in and out feel symmetric.
 * Snaps to the target once it is visually indistinguishable.
 */
export function stepCamera(cur: Camera, target: Camera, dtSeconds: number): { cam: Camera; settled: boolean } {
  const a = 1 - Math.exp(-EASE_RATE * dtSeconds);
  const zoom = cur.zoom * Math.pow(target.zoom / cur.zoom, a);
  const next: Camera = { x: cur.x + (target.x - cur.x) * a, y: cur.y + (target.y - cur.y) * a, zoom };
  const settled =
    Math.abs(target.x - next.x) * next.zoom < 0.1 &&
    Math.abs(target.y - next.y) * next.zoom < 0.1 &&
    Math.abs(Math.log(target.zoom / next.zoom)) < 0.001;
  return settled ? { cam: { ...target }, settled: true } : { cam: next, settled: false };
}
