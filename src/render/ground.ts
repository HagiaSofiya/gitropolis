import { project } from '../city/iso';
import type { CityLayout, Rect } from '../city/layout';
import { mix } from '../city/palette';
import { SLAB_PX } from './camera';
import type { Theme } from './theme';

function tracePlane(ctx: CanvasRenderingContext2D, r: Rect, z = 0): void {
  const a = project(r.x, r.y, z);
  const b = project(r.x + r.w, r.y, z);
  const c = project(r.x + r.w, r.y + r.d, z);
  const d = project(r.x, r.y + r.d, z);
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.lineTo(c.sx, c.sy);
  ctx.lineTo(d.sx, d.sy);
  ctx.closePath();
}

/** The city sits on a slab like a tabletop model: slab sides, road surface, centre lines, district plates. */
export function drawGround(ctx: CanvasRenderingContext2D, layout: CityLayout, theme: Theme): void {
  const { w, d } = layout.bounds;
  const whole: Rect = { x: 0, y: 0, w, d };

  // Slab sides (the two faces the viewer sees).
  const left = project(0, d);
  const front = project(w, d);
  const right = project(w, 0);
  ctx.fillStyle = theme.groundSide;
  ctx.beginPath();
  ctx.moveTo(left.sx, left.sy);
  ctx.lineTo(front.sx, front.sy);
  ctx.lineTo(front.sx, front.sy + SLAB_PX);
  ctx.lineTo(left.sx, left.sy + SLAB_PX);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = mix(theme.groundSide, '#000000', 0.25);
  ctx.beginPath();
  ctx.moveTo(front.sx, front.sy);
  ctx.lineTo(right.sx, right.sy);
  ctx.lineTo(right.sx, right.sy + SLAB_PX);
  ctx.lineTo(front.sx, front.sy + SLAB_PX);
  ctx.closePath();
  ctx.fill();

  // Road surface is the base; district plates sit on top of it.
  tracePlane(ctx, whole);
  ctx.fillStyle = theme.road;
  ctx.fill();

  ctx.strokeStyle = theme.roadLine;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 7]);
  for (const road of layout.roads) {
    ctx.beginPath();
    if (road.w >= road.d) {
      const a = project(road.x + 0.5, road.y + road.d / 2);
      const b = project(road.x + road.w - 0.5, road.y + road.d / 2);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    } else {
      const a = project(road.x + road.w / 2, road.y + 0.5);
      const b = project(road.x + road.w / 2, road.y + road.d - 0.5);
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  for (const dist of layout.districts) {
    tracePlane(ctx, dist);
    ctx.fillStyle = mix(theme.plate, dist.color, 0.1);
    ctx.fill();
    ctx.strokeStyle = mix(theme.plate, dist.color, 0.4);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
