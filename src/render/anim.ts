/** A building's height animation: either rising out of the ground or easing to a corrected height. */
export interface HeightAnim {
  from: number;
  to: number;
  /** Start time in ms; may be in the future for staggered rises. */
  t0: number;
  dur: number;
  /** First appearance overshoots slightly, like a building settling into place. */
  spring: boolean;
}

/** Eases 0..1 to 0..1. `spring` adds a small overshoot (easeOutBack); otherwise easeOutCubic. */
export function ease(x: number, spring: boolean): number {
  const t = Math.min(1, Math.max(0, x)) - 1;
  if (!spring) return 1 + t * t * t;
  const c1 = 1.15;
  return 1 + (c1 + 1) * t * t * t + c1 * t * t;
}

/** Height in floors at time `now`: `from` until the animation starts, `to` once it is done. */
export function animatedHeight(a: HeightAnim, now: number): number {
  if (now <= a.t0) return a.from;
  const c = Math.min(1, (now - a.t0) / a.dur);
  return Math.max(0, a.from + (a.to - a.from) * ease(c, a.spring));
}
