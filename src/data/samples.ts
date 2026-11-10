import type { UserCity } from '../types';

/** Logins with a bundled snapshot in public/samples/. Filled in when snapshots are generated. */
export const SAMPLE_LOGINS: readonly string[] = ['garrytan', 'poteto', 'yetone'];

export function isSample(login: string): boolean {
  return SAMPLE_LOGINS.includes(login.toLowerCase());
}

export async function loadSample(login: string): Promise<UserCity> {
  const res = await fetch(`/samples/${encodeURIComponent(login.toLowerCase())}.json`);
  if (!res.ok) throw new Error(`No bundled sample for ${login}.`);
  return (await res.json()) as UserCity;
}
