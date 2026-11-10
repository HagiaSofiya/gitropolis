import { parseHex } from '../city/palette';
import type { Theme } from './theme';

/** Small seeded PRNG so the same theme always produces the same sky. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface Cloud { x: number; y: number; s: number; v: number; a: number }
interface Drop { x: number; y: number; len: number; v: number }
interface Star { x: number; y: number; r: number; phase: number; rate: number }
interface Mote { x: number; y: number; r: number; vx: number; vy: number; phase: number }
interface Band { x: number; y: number; w: number; h: number; v: number; a: number }

const CLOUD_PUFFS: readonly (readonly [number, number, number])[] = [
  [-0.9, 0.2, 0.5], [-0.35, -0.1, 0.65], [0.25, -0.2, 0.75], [0.85, 0.05, 0.55], [0.2, 0.25, 0.6],
];

/**
 * Weather and night-sky particles, in screen space. Layers: `drawBack` (stars,
 * clouds) goes behind the city, `drawFront` (fog, rain, motes) in front of it.
 *
 * With `animated` false (prefers-reduced-motion) nothing moves: stars, clouds
 * and fog are drawn still, and rain and drifting motes are left out entirely.
 */
export class Effects {
  private key = '';
  private w = 0;
  private h = 0;
  private animated = true;
  private theme: Theme | null = null;
  private time = 0;
  private clouds: Cloud[] = [];
  private drops: Drop[] = [];
  private stars: Star[] = [];
  private motes: Mote[] = [];
  private bands: Band[] = [];

  /** True while something is moving and frames must keep coming. */
  get active(): boolean {
    return (
      this.animated &&
      (this.clouds.length > 0 || this.drops.length > 0 || this.stars.length > 0 || this.motes.length > 0 || this.bands.length > 0)
    );
  }

  /** (Re)seeds the particles when the theme, size or motion preference changes. */
  configure(theme: Theme, w: number, h: number, animated: boolean): void {
    const sameSize = Math.abs(w - this.w) < 1 && Math.abs(h - this.h) < 1;
    if (theme.key === this.key && sameSize && animated === this.animated) return;
    this.key = theme.key;
    this.theme = theme;
    this.w = w;
    this.h = h;
    this.animated = animated;
    const rnd = mulberry32(0x9e3779b1);
    const area = w * h;

    const starry = theme.night && (theme.weather === 'sunny' || theme.weather === 'cloudy');
    const starCount = starry ? Math.min(170, Math.round(area / 9000)) * (theme.weather === 'cloudy' ? 0.35 : 1) : 0;
    this.stars = Array.from({ length: Math.round(starCount) }, () => ({
      x: rnd() * w,
      y: rnd() * h * 0.62,
      r: 0.5 + rnd() * 1.1,
      phase: rnd() * Math.PI * 2,
      rate: 0.8 + rnd() * 2,
    }));

    this.clouds =
      theme.weather === 'cloudy'
        ? Array.from({ length: 7 }, () => ({
            x: rnd() * (w + 300) - 150,
            y: h * (0.06 + rnd() * 0.34),
            s: 38 + rnd() * 52,
            v: 4 + rnd() * 9,
            a: theme.night ? 0.8 : 0.78,
          }))
        : [];

    this.bands =
      theme.weather === 'fog'
        ? Array.from({ length: 5 }, (_, i) => ({
            x: rnd() * w,
            y: h * (0.3 + (i / 5) * 0.62),
            w: w * (0.45 + rnd() * 0.3),
            h: 34 + rnd() * 40,
            v: (i % 2 ? 1 : -1) * (5 + rnd() * 8),
            a: theme.night ? 0.3 : 0.42,
          }))
        : [];

    this.drops =
      theme.weather === 'rain' && animated
        ? Array.from({ length: Math.min(260, Math.round(area / 4500)) }, () => ({
            x: rnd() * (w + 80),
            y: rnd() * h,
            len: 12 + rnd() * 14,
            v: 620 + rnd() * 380,
          }))
        : [];

    this.motes =
      theme.weather === 'sunny' && !theme.night && animated
        ? Array.from({ length: 34 }, () => ({
            x: rnd() * w,
            y: rnd() * h,
            r: 0.8 + rnd() * 1.6,
            vx: 4 + rnd() * 8,
            vy: -(3 + rnd() * 7),
            phase: rnd() * Math.PI * 2,
          }))
        : [];
  }

  update(dt: number): void {
    if (!this.animated) return;
    this.time += dt;
    const { w, h } = this;
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x - c.s * 1.6 > w) c.x = -c.s * 1.6;
    }
    for (const b of this.bands) {
      b.x += b.v * dt;
      if (b.x > w + b.w) b.x = -b.w;
      if (b.x < -b.w) b.x = w + b.w;
    }
    for (const d of this.drops) {
      d.y += d.v * dt;
      d.x -= d.v * dt * 0.25;
      if (d.y > h) {
        d.y = -d.len;
        d.x = Math.random() * (w + 80);
      }
      if (d.x < -20) d.x += w + 80;
    }
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x > w) m.x = 0;
      if (m.y < 0) m.y = h;
    }
  }

  /** Behind the city: stars and clouds. */
  drawBack(ctx: CanvasRenderingContext2D): void {
    const theme = this.theme;
    if (!theme) return;
    if (this.stars.length > 0) {
      ctx.fillStyle = '#ffffff';
      for (const s of this.stars) {
        ctx.globalAlpha = this.animated ? 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * s.rate + s.phase)) : 0.75;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (this.clouds.length > 0) {
      ctx.fillStyle = theme.cloudColor;
      for (const c of this.clouds) {
        ctx.globalAlpha = c.a;
        ctx.beginPath();
        for (const [dx, dy, r] of CLOUD_PUFFS) {
          ctx.moveTo(c.x + dx * c.s + r * c.s, c.y + dy * c.s * 0.6);
          ctx.arc(c.x + dx * c.s, c.y + dy * c.s * 0.6, r * c.s, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /** In front of the city: fog, rain and drifting light motes. */
  drawFront(ctx: CanvasRenderingContext2D): void {
    const theme = this.theme;
    if (!theme) return;
    const { w, h } = this;

    if (this.bands.length > 0) {
      ctx.fillStyle = rgba(theme.fogColor, theme.night ? 0.14 : 0.16);
      ctx.fillRect(0, 0, w, h);
      for (const b of this.bands) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(b.w, b.h);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, rgba(theme.fogColor, b.a));
        g.addColorStop(1, rgba(theme.fogColor, 0));
        ctx.fillStyle = g;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      }
    }

    if (this.drops.length > 0) {
      ctx.strokeStyle = theme.rainColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const d of this.drops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.25, d.y + d.len);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (this.motes.length > 0) {
      ctx.fillStyle = '#FFF1C2';
      for (const m of this.motes) {
        ctx.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(this.time * 1.6 + m.phase));
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}
