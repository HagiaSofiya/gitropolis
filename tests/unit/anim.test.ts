import { describe, expect, it } from 'vitest';
import { animatedHeight, ease, type HeightAnim } from '../../src/render/anim';

describe('ease', () => {
  it('starts at 0 and ends at exactly 1, for both curves', () => {
    for (const spring of [false, true]) {
      expect(ease(0, spring)).toBeCloseTo(0, 9);
      expect(ease(1, spring)).toBeCloseTo(1, 9);
    }
  });
  it('clamps input outside 0..1', () => {
    expect(ease(-3, false)).toBeCloseTo(0, 9);
    expect(ease(7, true)).toBeCloseTo(1, 9);
  });
  it('easeOutCubic never overshoots and only goes up', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = ease(i / 100, false);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(1 + 1e-12);
      prev = v;
    }
  });
  it('the spring curve overshoots a little, then settles', () => {
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => ease(i / 100, true)));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThan(1.15); // a gentle settle, not a bounce
  });
});

describe('animatedHeight', () => {
  const rise: HeightAnim = { from: 0, to: 8, t0: 1000, dur: 700, spring: true };

  it('holds the start height until the (staggered) start time', () => {
    expect(animatedHeight(rise, 0)).toBe(0);
    expect(animatedHeight(rise, 1000)).toBe(0);
  });
  it('lands exactly on the final height when finished', () => {
    expect(animatedHeight(rise, 1700)).toBeCloseTo(8, 9);
    expect(animatedHeight(rise, 99_999)).toBeCloseTo(8, 9);
  });
  it('is partway up in the middle', () => {
    const mid = animatedHeight(rise, 1350);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(4); // out-curves are front-loaded
  });
  it('can shrink: an estimate replaced by a smaller exact count eases down', () => {
    const shrink: HeightAnim = { from: 9, to: 4, t0: 0, dur: 450, spring: false };
    expect(animatedHeight(shrink, 0)).toBe(9);
    expect(animatedHeight(shrink, 225)).toBeLessThan(9);
    expect(animatedHeight(shrink, 225)).toBeGreaterThan(4);
    expect(animatedHeight(shrink, 450)).toBeCloseTo(4, 9);
  });
  it('never returns a negative height', () => {
    expect(animatedHeight({ from: 0, to: 1, t0: 0, dur: 100, spring: true }, 1)).toBeGreaterThanOrEqual(0);
  });
});
