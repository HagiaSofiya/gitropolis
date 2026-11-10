import type { Theme } from './theme';

/** Fills the whole viewport (CSS px) with the sky gradient and the sun or moon. */
export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, theme: Theme, topInset = 0): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, theme.skyTop);
  g.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const body = theme.celestial;
  if (!body) return;
  const cx = w * 0.82;
  // Sit below any floating header so the sun or moon is never half hidden.
  const cy = topInset + Math.min(h * 0.12, 70) + 36;
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * (body.kind === 'sun' ? 0.45 : 0.28));
  halo.addColorStop(0, body.color);
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = body.alpha * (body.kind === 'sun' ? 0.85 : 0.35);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // A crisp disc on top of the halo: a full moon at night, a bright sun by day.
  ctx.globalAlpha = body.alpha;
  ctx.fillStyle = body.color;
  ctx.beginPath();
  ctx.arc(cx, cy, body.kind === 'sun' ? 30 : 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
