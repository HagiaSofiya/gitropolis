import { describe, expect, it } from 'vitest';
import { layoutCity } from '../../src/city/layout';
import { makeSkeletonCity, skeletonLayout } from '../../src/city/skeleton';
import {
  CLOUDY_BELOW, FOG_BELOW, WEATHERS, activityScore, isWeather, weatherFor,
} from '../../src/city/weather';
import { themeFor } from '../../src/render/theme';

const act = (events30d: number, pushes30d = 0) => ({ events30d, pushes30d });

describe('activityScore', () => {
  it('weighs pushes four times a non-push event', () => {
    expect(activityScore(act(10, 10))).toBe(20);
    expect(activityScore(act(10, 0))).toBe(5);
    expect(activityScore(act(10, 5))).toBe(12.5);
  });
  it('never goes negative on inconsistent input', () => {
    expect(activityScore(act(2, 9))).toBeGreaterThanOrEqual(0);
    expect(activityScore(act(-5, -5))).toBe(0);
  });
});

describe('weatherFor', () => {
  it('is rain only when there is no public activity at all', () => {
    expect(weatherFor(act(0))).toBe('rain');
    expect(weatherFor(act(1))).not.toBe('rain');
  });
  it('maps quiet to fog, moderate to clouds, very active to sun', () => {
    expect(weatherFor(act(1))).toBe('fog');
    expect(weatherFor(act(8, 0))).toBe('fog'); // score 4
    expect(weatherFor(act(8, 8))).toBe('cloudy'); // score 16
    expect(weatherFor(act(100, 30))).toBe('sunny'); // score 95
  });
  it('switches exactly at the documented thresholds', () => {
    // pushes-only events: score = 2 * n
    expect(weatherFor(act(4, 4))).toBe('fog'); // 8 < FOG_BELOW
    expect(weatherFor(act(5, 5))).toBe('cloudy'); // 10 === FOG_BELOW
    expect(weatherFor(act(19, 19))).toBe('cloudy'); // 38
    expect(weatherFor(act(20, 20))).toBe('sunny'); // 40 === CLOUDY_BELOW
    expect(FOG_BELOW).toBeLessThan(CLOUDY_BELOW);
  });
  it('agrees with the bundled samples: busy accounts are sunny', () => {
    expect(weatherFor({ events30d: 198, pushes30d: 10 })).toBe('sunny');
    expect(weatherFor({ events30d: 98, pushes30d: 34 })).toBe('sunny');
    expect(weatherFor({ events30d: 8, pushes30d: 8 })).toBe('cloudy');
  });
});

describe('isWeather', () => {
  it('accepts only the four known values', () => {
    for (const w of WEATHERS) expect(isWeather(w)).toBe(true);
    expect(isWeather('snow')).toBe(false);
    expect(isWeather(null)).toBe(false);
    expect(isWeather('')).toBe(false);
  });
});

describe('themeFor', () => {
  it('gives every weather and time of day a distinct, cached theme', () => {
    const keys = new Set<string>();
    for (const w of WEATHERS) {
      for (const night of [false, true]) {
        const t = themeFor(w, night);
        expect(themeFor(w, night)).toBe(t);
        keys.add(t.key);
      }
    }
    expect(keys.size).toBe(8);
  });
  it('is brighter by day than at night and dimmer sky for bad weather', () => {
    const lum = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16);
      return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
    };
    for (const w of WEATHERS) {
      expect(lum(themeFor(w, false).skyBottom)).toBeGreaterThan(lum(themeFor(w, true).skyBottom));
      expect(themeFor(w, true).litStrength).toBeGreaterThanOrEqual(themeFor(w, false).litStrength);
    }
    expect(lum(themeFor('sunny', false).skyTop)).toBeGreaterThan(lum(themeFor('rain', false).skyTop));
    expect(themeFor('sunny', false).celestial?.kind).toBe('sun');
    expect(themeFor('sunny', true).celestial?.kind).toBe('moon');
    expect(themeFor('fog', false).celestial).toBeNull();
  });
  it('darkens the scene more at night than by day for the same weather', () => {
    for (const w of WEATHERS) expect(themeFor(w, true).tintAmount).toBeGreaterThan(themeFor(w, false).tintAmount);
  });
});

describe('skeleton city', () => {
  it('is a real, valid layout with several districts', () => {
    const layout = skeletonLayout();
    expect(layout.buildings).toHaveLength(36);
    expect(layout.districts.length).toBeGreaterThan(1);
    expect(skeletonLayout()).toBe(layout); // built once
  });
  it('is deterministic', () => {
    expect(layoutCity(makeSkeletonCity(), 0).buildings).toEqual(layoutCity(makeSkeletonCity(), 0).buildings);
  });
  it('uses ids that can never collide with real repos', () => {
    expect(makeSkeletonCity().repos.every((r) => r.id < 0)).toBe(true);
  });
});
