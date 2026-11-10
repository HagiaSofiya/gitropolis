import { FLOOR_PX, project } from '../city/iso';
import type { Building, CityLayout } from '../city/layout';
import { skeletonLayout } from '../city/skeleton';
import { buildingScreenBox, drawBuilding, type HighlightState } from './buildings';
import {
  MAX_ZOOM, clampCenter, fitCamera, layoutScreenBox, minZoomFor, moveCamera, stepCamera, zoomAt, type Camera,
} from './camera';
import { animatedHeight, type HeightAnim } from './anim';
import { Effects } from './effects';
import { drawGround } from './ground';
import { hitTest } from './hitTest';
import { drawSky } from './sky';
import { DAY_THEME, type Theme } from './theme';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface HoverInfo {
  id: number;
  /** Pointer position in CSS px relative to the canvas. */
  x: number;
  y: number;
}

export interface RendererEvents {
  onHover(hover: HoverInfo | null): void;
  onSelect(id: number | null): void;
}

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const LABEL_FONT = '600 11px "JetBrains Mono", ui-monospace, Menlo, monospace';
const DRAG_THRESHOLD_PX = 4;
const KEY_STEP_PX = 110;
const KEY_STEP_BIG_PX = 260;
const KEY_ZOOM = 1.3;
const LABEL_MIN_ZOOM = 0.22;

/** A building rises out of the ground over this long, staggered back to front. */
const RISE_MS = 720;
const STAGGER_MS = 7;
const MAX_STAGGER_MS = 900;
/** When an exact commit count arrives, the height eases to it over this long. */
const RETARGET_MS = 450;

interface Gesture {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

interface Pinch {
  dist: number;
  midX: number;
  midY: number;
}

/**
 * Imperative canvas renderer. React tells it about the layout, size, insets,
 * theme and highlight state; it owns the camera, the animation loop and all
 * pointer and keyboard input, and reports hover and selection back through `events`.
 *
 * The backing store is scaled by devicePixelRatio so the city is sharp on
 * Retina screens; every coordinate the renderer takes or exposes is in CSS px.
 *
 * Camera model: `current` is what is drawn, `target` is where it is heading.
 * Drag and pinch move both (direct manipulation); wheel, keys and buttons move
 * only `target`, and `current` eases after it.
 *
 * Frame model: the city itself (ground and buildings) is drawn to an offscreen
 * "world" canvas that is only redrawn when something about it changes: camera,
 * theme, layout, highlight, or a building mid-rise. Every frame then costs
 * one image blit plus the weather particles, which is what keeps 150+
 * buildings at 60fps under continuous rain or twinkling stars. The frame loop
 * only runs while something is moving.
 */
export class CityRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly world: HTMLCanvasElement;
  private readonly worldCtx: CanvasRenderingContext2D;
  private worldDirty = true;
  private wasMoving = false;
  private readonly effects = new Effects();

  private layout: CityLayout | null = null;
  private skeleton = false;
  private byId = new Map<number, Building>();
  private anims = new Map<number, HeightAnim>();
  private animEnd = 0;
  private readonly bornAt = performance.now();

  private theme: Theme = DAY_THEME;
  private insets: Insets = NO_INSETS;
  private current: Camera = { x: 0, y: 0, zoom: 1 };
  private target: Camera = { x: 0, y: 0, zoom: 1 };
  private fitZoom = 1;
  /** Once the user has moved the camera we stop auto-fitting on resize/inset changes. */
  private userMoved = false;
  private vw = 1;
  private vh = 1;
  private dpr = 1;

  private hoverId: number | null = null;
  private focusId: number | null = null;
  private selectedId: number | null = null;

  private raf = 0;
  private lastFrame = 0;
  private reduceMotion = false;
  private readonly motionQuery: MediaQueryList | null;

  private readonly pointers = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  private pinch: Pinch | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly events: RendererEvents | null = null,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available.');
    this.ctx = ctx;
    this.world = document.createElement('canvas');
    const wctx = this.world.getContext('2d');
    if (!wctx) throw new Error('Canvas 2D is not available.');
    this.worldCtx = wctx;

    this.motionQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reduceMotion = this.motionQuery?.matches ?? false;
    this.motionQuery?.addEventListener('change', this.onMotionChange);

    if (events) {
      canvas.addEventListener('pointerdown', this.onPointerDown);
      canvas.addEventListener('pointermove', this.onPointerMove);
      canvas.addEventListener('pointerup', this.onPointerUp);
      canvas.addEventListener('pointercancel', this.onPointerCancel);
      canvas.addEventListener('pointerleave', this.onPointerLeave);
      canvas.addEventListener('wheel', this.onWheel, { passive: false });
      canvas.addEventListener('keydown', this.onKeyDown);
      canvas.style.touchAction = 'none';
      canvas.style.cursor = 'grab';
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.motionQuery?.removeEventListener('change', this.onMotionChange);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onPointerDown);
    c.removeEventListener('pointermove', this.onPointerMove);
    c.removeEventListener('pointerup', this.onPointerUp);
    c.removeEventListener('pointercancel', this.onPointerCancel);
    c.removeEventListener('pointerleave', this.onPointerLeave);
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('keydown', this.onKeyDown);
  }

  /* ---------- state from React ---------- */

  /**
   * Show `layout`; with no layout and `loading` true, show the ghost skeleton
   * city instead. Buildings rise when they first appear and ease to new
   * heights when exact commit counts replace estimates.
   */
  setLayout(layout: CityLayout | null, loading = false): void {
    const showSkeleton = layout === null && loading;
    const next = layout ?? (showSkeleton ? skeletonLayout() : null);
    const first = this.layout === null;
    this.skeleton = showSkeleton;
    this.layout = next;
    this.byId = new Map(next?.buildings.map((b) => [b.repoId, b]) ?? []);
    this.retarget(next);
    this.updateFit(first || !this.userMoved, !first);
    this.invalidate();
  }

  setTheme(theme: Theme): void {
    if (theme.key === this.theme.key) return;
    this.theme = theme;
    this.invalidate();
  }

  /** Space covered by floating UI; the city is fitted and centred in what remains. */
  setInsets(insets: Insets): void {
    this.insets = insets;
    this.updateFit(!this.userMoved, true);
    this.invalidate();
  }

  setHighlight(id: number | null): void {
    if (id === this.focusId) return;
    this.focusId = id;
    this.invalidate();
  }

  setSelected(id: number | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.invalidate();
  }

  /** Re-read the element size and devicePixelRatio. Call on resize and when the DPR changes. */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.vw = Math.max(1, rect.width);
    this.vh = Math.max(1, rect.height);
    this.dpr = window.devicePixelRatio || 1;
    const pw = Math.max(1, Math.round(this.vw * this.dpr));
    const ph = Math.max(1, Math.round(this.vh * this.dpr));
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.world.width = pw;
    this.world.height = ph;
    this.updateFit(!this.userMoved, false);
    this.worldDirty = true;
    this.draw(); // resizing clears the canvas, so draw synchronously to avoid a flash
  }

  get size(): { width: number; height: number; dpr: number } {
    return { width: this.vw, height: this.vh, dpr: this.dpr };
  }

  /* ---------- camera API ---------- */

  /** Zoom by `factor` about the centre of the visible (inset) area. */
  zoomBy(factor: number): void {
    const { px, py } = this.innerCentre();
    this.applyTarget(zoomAt(this.target, factor, px, py, this.vw, this.vh, this.minZoom()));
  }

  /** Back to the fitted view. */
  resetView(): void {
    this.userMoved = false;
    this.updateFit(true, true);
    this.invalidate();
  }

  /** Ease the camera so a building is centred in the visible area, zooming in a little if the view is wide. */
  centerOn(id: number): void {
    const b = this.byId.get(id);
    if (!b) return;
    const p = project(b.x + b.w / 2, b.y + b.d / 2, (b.floors * FLOOR_PX) / 2);
    const zoom = Math.min(MAX_ZOOM, Math.max(this.target.zoom, 0.9));
    const { left, right, top, bottom } = this.insets;
    const next: Camera = {
      x: p.sx - (left - right) / 2 / zoom,
      y: p.sy - (top - bottom) / 2 / zoom,
      zoom,
    };
    this.applyTarget(next);
  }

  /**
   * Renders the current view (sky, city, district labels; no particles or
   * hover) to a new canvas `scale` times the CSS size. Buildings are drawn at
   * their final height even if a rise is still in progress.
   */
  capture(scale: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(this.vw * scale));
    out.height = Math.max(1, Math.round(this.vh * scale));
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available.');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawSky(ctx, this.vw, this.vh, this.theme, this.insets.top);
    this.paintWorld(ctx, Math.max(performance.now(), this.animEnd));
    if (this.layout && !this.skeleton) this.drawLabels(ctx, this.layout);
    return out;
  }

  /* ---------- internals ---------- */

  private innerCentre(): { px: number; py: number } {
    const { left, right, top, bottom } = this.insets;
    return { px: this.vw / 2 + (left - right) / 2, py: this.vh / 2 + (top - bottom) / 2 };
  }

  private minZoom(): number {
    return minZoomFor(this.fitZoom);
  }

  private computeFit(): Camera | null {
    if (!this.layout) return null;
    const { top, right, bottom, left } = this.insets;
    const innerW = Math.max(1, this.vw - left - right);
    const innerH = Math.max(1, this.vh - top - bottom);
    const pad = Math.min(48, Math.min(innerW, innerH) * 0.08);
    const fit = fitCamera(this.layout, innerW, innerH, pad);
    // fitCamera centres on the inner box; shift so that box lands at its place in the viewport.
    return {
      x: fit.x - (left - right) / 2 / fit.zoom,
      y: fit.y - (top - bottom) / 2 / fit.zoom,
      zoom: fit.zoom,
    };
  }

  /** Always refresh the fitted zoom (it bounds zooming out); only move the camera when asked. */
  private updateFit(moveCameraToFit: boolean, animate: boolean): void {
    const fit = this.computeFit();
    if (!fit) return;
    this.fitZoom = fit.zoom;
    if (!moveCameraToFit) return;
    this.target = fit;
    if (!animate || this.reduceMotion) this.current = { ...fit };
  }

  /** Set a new eased target (wheel, keys, buttons, centerOn): marks the camera as user-driven. */
  private applyTarget(cam: Camera): void {
    this.userMoved = true;
    this.setHover(null); // the pointer is no longer over what it was once the camera moves
    this.target = this.layout ? clampCenter(cam, layoutScreenBox(this.layout)) : cam;
    this.invalidate();
  }

  /** Move both cameras at once: dragging and pinching must not lag behind the fingers. */
  private applyDirect(cam: Camera): void {
    this.userMoved = true;
    const clamped = this.layout ? clampCenter(cam, layoutScreenBox(this.layout)) : cam;
    this.current = clamped;
    this.target = { ...clamped };
    this.invalidate();
  }

  /* ---------- height animation ---------- */

  private displayedFloors(b: Building, now: number): number {
    const a = this.anims.get(b.repoId);
    return a ? animatedHeight(a, now) : b.floors;
  }

  /** Start a rise for new buildings and an ease for buildings whose height changed. */
  private retarget(layout: CityLayout | null): void {
    const now = performance.now();
    if (!layout || this.reduceMotion) {
      this.anims.clear();
      return;
    }
    const next = new Map<number, HeightAnim>();
    layout.buildings.forEach((b, i) => {
      const old = this.anims.get(b.repoId);
      if (!old) {
        const delay = Math.min(MAX_STAGGER_MS, i * STAGGER_MS);
        next.set(b.repoId, { from: 0, to: b.floors, t0: now + delay, dur: RISE_MS, spring: true });
      } else if (Math.abs(old.to - b.floors) > 0.01) {
        const shown = this.displayedFloors(b, now);
        next.set(b.repoId, { from: shown, to: b.floors, t0: now, dur: RETARGET_MS, spring: false });
      } else {
        next.set(b.repoId, old);
      }
    });
    this.anims = next;
    this.animEnd = Math.max(0, ...[...next.values()].map((a) => a.t0 + a.dur));
  }

  /* ---------- frame loop ---------- */

  /** The world changed: redraw it on the next frame. */
  private invalidate(): void {
    this.worldDirty = true;
    this.schedule();
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private frame(t: number): void {
    this.raf = 0;
    const dt = this.lastFrame ? Math.min(0.05, (t - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = t;

    const before = this.current;
    let cameraMoving = false;
    if (this.reduceMotion) {
      this.current = { ...this.target };
    } else {
      const step = stepCamera(this.current, this.target, dt);
      this.current = step.cam;
      cameraMoving = !step.settled;
    }
    if (cameraMoving || before.x !== this.current.x || before.y !== this.current.y || before.zoom !== this.current.zoom) {
      this.worldDirty = true;
    }

    this.effects.configure(this.theme, this.vw, this.vh, !this.reduceMotion);
    this.effects.update(dt);
    this.draw();

    const now = performance.now();
    const animating =
      cameraMoving || this.effects.active || now < this.animEnd || (this.skeleton && !this.reduceMotion);
    if (animating) this.schedule();
    else this.lastFrame = 0;
  }

  private readonly onMotionChange = (e: MediaQueryListEvent): void => {
    this.reduceMotion = e.matches;
    if (e.matches) {
      this.current = { ...this.target };
      this.anims.clear();
    }
    this.invalidate();
  };

  private local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pick(px: number, py: number): Building | null {
    if (!this.layout || this.skeleton) return null;
    const { x, y, zoom } = this.current;
    return hitTest(this.layout.buildings, (px - this.vw / 2) / zoom + x, (py - this.vh / 2) / zoom + y);
  }

  /* ---------- input ---------- */

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    this.canvas.setPointerCapture(e.pointerId);
    this.setHover(null);
    if (this.pointers.size === 1) {
      this.gesture = { startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false };
    } else if (this.pointers.size === 2) {
      if (this.gesture) this.gesture.moved = true; // a second finger turns the touch into a pinch, never a tap
      this.pinch = this.measurePinch();
    }
  };

  private measurePinch(): Pinch | null {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return null;
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);

    if (this.pointers.size >= 2) {
      const now = this.measurePinch();
      if (now && this.pinch) {
        let cam = zoomAt(this.current, now.dist / this.pinch.dist, now.midX, now.midY, this.vw, this.vh, this.minZoom());
        cam = moveCamera(cam, -(now.midX - this.pinch.midX), -(now.midY - this.pinch.midY));
        this.applyDirect(cam);
      }
      this.pinch = now;
      return;
    }

    const g = this.gesture;
    if (g && this.pointers.size === 1) {
      if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) > DRAG_THRESHOLD_PX) {
        g.moved = true;
        this.canvas.style.cursor = 'grabbing';
      }
      if (g.moved) this.applyDirect(moveCamera(this.current, -(p.x - g.lastX), -(p.y - g.lastY)));
      g.lastX = p.x;
      g.lastY = p.y;
      return;
    }

    if (e.pointerType === 'mouse') this.updateHover(p.x, p.y);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const p = this.local(e);
    const g = this.gesture;
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    this.pinch = null;

    if (this.pointers.size === 0) {
      this.gesture = null;
      this.canvas.style.cursor = 'grab';
      if (wasSingle && g && !g.moved) {
        const hit = this.pick(p.x, p.y);
        this.events?.onSelect(hit ? hit.repoId : null);
        if (e.pointerType === 'mouse') this.updateHover(p.x, p.y);
      }
    } else if (this.pointers.size === 1) {
      // Pinch ended with one finger still down: carry on as a pan from where it is.
      const [rest] = [...this.pointers.values()];
      if (rest) this.gesture = { startX: rest.x, startY: rest.y, lastX: rest.x, lastY: rest.y, moved: true };
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    this.pinch = null;
    if (this.pointers.size === 0) {
      this.gesture = null;
      this.canvas.style.cursor = 'grab';
    }
  };

  private readonly onPointerLeave = (): void => {
    if (this.pointers.size === 0) this.setHover(null);
  };

  private updateHover(px: number, py: number): void {
    const hit = this.pick(px, py);
    this.canvas.style.cursor = hit ? 'pointer' : 'grab';
    if (!hit) {
      this.setHover(null);
      return;
    }
    this.hoverId = hit.repoId;
    this.events?.onHover({ id: hit.repoId, x: px, y: py });
    this.invalidate();
  }

  private setHover(next: null): void {
    if (this.hoverId === null) return;
    this.hoverId = next;
    this.events?.onHover(null);
    this.canvas.style.cursor = 'grab';
    this.invalidate();
  }

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    // Trackpad pinch arrives as ctrl+wheel with small deltas, so it needs a larger gain.
    const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0018));
    const p = this.local(e);
    this.setHover(null);
    this.applyTarget(zoomAt(this.target, factor, p.x, p.y, this.vw, this.vh, this.minZoom()));
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? KEY_STEP_BIG_PX : KEY_STEP_PX;
    switch (e.key) {
      case 'ArrowLeft':
        this.applyTarget(moveCamera(this.target, -step, 0));
        break;
      case 'ArrowRight':
        this.applyTarget(moveCamera(this.target, step, 0));
        break;
      case 'ArrowUp':
        this.applyTarget(moveCamera(this.target, 0, -step));
        break;
      case 'ArrowDown':
        this.applyTarget(moveCamera(this.target, 0, step));
        break;
      case '+':
      case '=':
        this.zoomBy(KEY_ZOOM);
        break;
      case '-':
      case '_':
        this.zoomBy(1 / KEY_ZOOM);
        break;
      case '0':
      case 'Home':
        this.resetView();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  /* ---------- drawing ---------- */

  private stateOf(b: Building): HighlightState {
    if (b.repoId === this.selectedId) return 2;
    return b.repoId === this.hoverId || b.repoId === this.focusId ? 1 : 0;
  }

  /** Ground and buildings, onto the offscreen world canvas (transparent background). */
  private drawWorld(now: number): void {
    const { worldCtx: ctx, vw, vh, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    this.paintWorld(ctx, now);
  }

  /** Paints ground and buildings for the current camera onto any context already scaled to CSS px. */
  private paintWorld(ctx: CanvasRenderingContext2D, now: number): void {
    const { vw, vh, theme, current: camera } = this;
    const layout = this.layout;
    if (!layout) return;

    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    drawGround(ctx, layout, theme);

    const halfW = vw / 2 / camera.zoom;
    const halfH = vh / 2 / camera.zoom;
    const pulse = this.skeleton && !this.reduceMotion ? (now - this.bornAt) / 1000 : 0;
    layout.buildings.forEach((b, i) => {
      const box = buildingScreenBox(b);
      if (
        box.maxX < camera.x - halfW || box.minX > camera.x + halfW ||
        box.maxY < camera.y - halfH || box.minY > camera.y + halfH
      ) return;
      const floors = this.displayedFloors(b, now);
      if (this.skeleton) {
        ctx.globalAlpha = 0.3 + 0.16 * Math.sin(pulse * 2.4 + i * 0.55);
        drawBuilding(ctx, b, theme, { floors, ghost: true });
        ctx.globalAlpha = 1;
      } else {
        drawBuilding(ctx, b, theme, { floors, state: this.stateOf(b) });
      }
    });
    ctx.restore();
  }

  draw(): void {
    const { ctx, vw, vh, dpr, theme } = this;
    const now = performance.now();
    const worldMoving = now < this.animEnd || (this.skeleton && !this.reduceMotion);
    // One more draw after the last animated frame, so buildings land on their exact final height.
    if (this.worldDirty || worldMoving || this.wasMoving) {
      this.drawWorld(now);
      this.worldDirty = false;
    }
    this.wasMoving = worldMoving;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSky(ctx, vw, vh, theme, this.insets.top);
    this.effects.configure(theme, vw, vh, !this.reduceMotion);
    this.effects.drawBack(ctx);
    ctx.drawImage(this.world, 0, 0, vw, vh);
    this.effects.drawFront(ctx);
    if (this.layout && !this.skeleton) this.drawLabels(ctx, this.layout);
  }

  /**
   * District names as small pills below each plate's front corner (nothing of
   * a district extends below its own front corner). Drawn on top of the scene
   * so a tall neighbour can't hide them; larger districts win when two collide.
   */
  private drawLabels(ctx: CanvasRenderingContext2D, layout: CityLayout): void {
    const { current: camera, vw, vh, theme } = this;
    if (camera.zoom < LABEL_MIN_ZOOM) return;
    ctx.font = LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const padX = 7;
    const h = 18;
    for (const d of layout.districts) {
      const p = project(d.x + d.w, d.y + d.d);
      const cx = (p.sx - camera.x) * camera.zoom + vw / 2;
      const cy = (p.sy - camera.y) * camera.zoom + vh / 2 + 14;
      const text = `${d.name.toUpperCase()} · ${d.count}`;
      const w = ctx.measureText(text).width + padX * 2;
      const box = { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
      if (box.x1 < 0 || box.x0 > vw || box.y1 < 0 || box.y0 > vh) continue;
      if (placed.some((o) => box.x0 < o.x1 && o.x0 < box.x1 && box.y0 < o.y1 && o.y0 < box.y1)) continue;
      placed.push(box);
      ctx.fillStyle = 'rgba(15, 19, 34, 0.78)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(box.x0, box.y0, w, h, 9);
      else ctx.rect(box.x0, box.y0, w, h);
      ctx.fill();
      ctx.fillStyle = theme.label;
      ctx.fillText(text, cx, cy + 0.5);
    }
  }
}
