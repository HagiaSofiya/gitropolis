import { mix } from '../city/palette';
import type { Weather } from '../types';

/** Everything the renderer needs to know about colour and light. */
export interface Theme {
  /** Identifies the theme for caches; two themes with the same key are identical. */
  key: string;
  weather: Weather;
  night: boolean;
  skyTop: string;
  skyBottom: string;
  /** Sun (day) or moon (night) disc, or null when hidden behind weather. */
  celestial: { kind: 'sun' | 'moon'; color: string; alpha: number } | null;
  ground: string;
  groundSide: string;
  road: string;
  roadLine: string;
  plate: string;
  label: string;
  /** Scene colour is blended this far towards `tint`: darkens and cools at night, greys out in weather. */
  tint: string;
  tintAmount: number;
  windowDark: string;
  windowLit: string;
  /** 0..1: how strongly lit windows glow. Low by day, high at night. */
  litStrength: number;
  cloudColor: string;
  fogColor: string;
  rainColor: string;
  ghost: string;
}

interface Sky {
  top: string;
  bottom: string;
  tint: string;
  tintAmount: number;
  celestial: Theme['celestial'];
  lit: number;
}

const DAY: Record<Weather, Sky> = {
  // Very active: sunny with a warm sky.
  sunny: { top: '#F1B97E', bottom: '#FCEFD8', tint: '#FFD9A0', tintAmount: 0.04, celestial: { kind: 'sun', color: '#FFE2A0', alpha: 0.9 }, lit: 0.45 },
  // Moderate: clouds.
  cloudy: { top: '#AEB9CC', bottom: '#E3E7EE', tint: '#8C98AE', tintAmount: 0.14, celestial: null, lit: 0.6 },
  // Quiet: fog.
  fog: { top: '#C7CBD2', bottom: '#EBECEE', tint: '#C3C8D0', tintAmount: 0.22, celestial: null, lit: 0.7 },
  // Dormant: rain under a dark, dusky sky.
  rain: { top: '#3A4560', bottom: '#6B7791', tint: '#27304A', tintAmount: 0.32, celestial: null, lit: 0.85 },
};

const NIGHT: Record<Weather, Sky> = {
  sunny: { top: '#080D22', bottom: '#2A3460', tint: '#0A1030', tintAmount: 0.5, celestial: { kind: 'moon', color: '#DCE4FF', alpha: 1 }, lit: 1 },
  cloudy: { top: '#0D1226', bottom: '#2A3050', tint: '#0A1030', tintAmount: 0.52, celestial: { kind: 'moon', color: '#9AA6D0', alpha: 0.55 }, lit: 1 },
  fog: { top: '#141A30', bottom: '#3A4260', tint: '#10183A', tintAmount: 0.5, celestial: null, lit: 1 },
  rain: { top: '#070B1A', bottom: '#1E2745', tint: '#080C22', tintAmount: 0.6, celestial: null, lit: 1 },
};

const BASE = {
  ground: '#2A2F45',
  groundSide: '#1A1D2E',
  road: '#242839',
  roadLine: '#5C6382',
  plate: '#363C57',
  label: '#D5D9EA',
};

const cache = new Map<string, Theme>();

/** Weather and day/night together decide sky, light and particles; the two are independent. */
export function themeFor(weather: Weather, night: boolean): Theme {
  const key = `${weather}:${night ? 'night' : 'day'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = (night ? NIGHT : DAY)[weather];
  const theme: Theme = {
    key,
    weather,
    night,
    skyTop: s.top,
    skyBottom: s.bottom,
    celestial: s.celestial,
    // The ground takes the tint too, so dusk and fog settle over the whole scene, not just the buildings.
    ground: mix(BASE.ground, s.tint, s.tintAmount * 0.6),
    groundSide: mix(BASE.groundSide, s.tint, s.tintAmount * 0.5),
    road: mix(BASE.road, s.tint, s.tintAmount * 0.6),
    roadLine: mix(BASE.roadLine, s.tint, s.tintAmount * 0.5),
    plate: mix(BASE.plate, s.tint, s.tintAmount * 0.5),
    label: BASE.label,
    tint: s.tint,
    tintAmount: s.tintAmount,
    windowDark: night ? 'rgba(2, 4, 18, 0.5)' : 'rgba(14, 18, 32, 0.30)',
    windowLit: night ? '#FFD27A' : '#FFE9A8',
    litStrength: s.lit,
    cloudColor: night ? '#3B4468' : weather === 'cloudy' ? '#F6F8FB' : '#FFFFFF',
    fogColor: night ? '#5A6483' : '#EEF0F3',
    rainColor: night ? '#9FB4E8' : '#D5E0F5',
    ghost: night ? '#7C89C2' : '#8F98B8',
  };
  cache.set(key, theme);
  return theme;
}

export const DAY_THEME: Theme = themeFor('sunny', false);
