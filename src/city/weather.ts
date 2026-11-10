import type { Activity, Weather } from '../types';

/** Score below which an account counts as quiet (fog) and below which it counts as moderate (clouds). */
export const FOG_BELOW = 10;
export const CLOUDY_BELOW = 40;

const PUSH_WEIGHT = 2;
const OTHER_EVENT_WEIGHT = 0.5;

/**
 * 30-day activity score. A push is worth four times any other public event
 * (stars, issues, comments), so a burst of watching does not read as work.
 */
export function activityScore(a: Activity): number {
  const pushes = Math.max(0, a.pushes30d);
  const others = Math.max(0, a.events30d - pushes);
  return pushes * PUSH_WEIGHT + others * OTHER_EVENT_WEIGHT;
}

/**
 * Very active: sunny. Moderate: clouds. Quiet: fog. Dormant (no public events
 * at all in 30 days): rain.
 */
export function weatherFor(a: Activity): Weather {
  if (a.events30d <= 0) return 'rain';
  const score = activityScore(a);
  if (score < FOG_BELOW) return 'fog';
  if (score < CLOUDY_BELOW) return 'cloudy';
  return 'sunny';
}

export const WEATHERS: readonly Weather[] = ['sunny', 'cloudy', 'fog', 'rain'];

export const WEATHER_LABEL: Readonly<Record<Weather, string>> = {
  sunny: 'Sunny',
  cloudy: 'Cloudy',
  fog: 'Fog',
  rain: 'Rain',
};

export function isWeather(value: string | null | undefined): value is Weather {
  return WEATHERS.includes(value as Weather);
}
