/** Muted, cohesive building palette. Chosen to sit well on both a warm day sky and a deep night one. */
export const PALETTE = [
  '#E4705F', // coral
  '#EBA94F', // amber
  '#A8B85A', // olive
  '#4FB391', // jade
  '#3FA7B5', // teal
  '#5B9BDB', // sky
  '#7480E0', // indigo
  '#A675DB', // violet
  '#D472B8', // orchid
  '#E8869A', // rose
  '#C9B28F', // sand
  '#8FA3B8', // steel
  '#B58A6B', // clay
  '#C94F6D', // crimson
] as const;

/** Unknown / missing language. */
export const NEUTRAL = '#7B8190';

/** Well-known languages keep the same colour in every city. */
const FIXED: Readonly<Record<string, string>> = {
  TypeScript: '#5B9BDB',
  JavaScript: '#EBA94F',
  Python: '#4FB391',
  Rust: '#E4705F',
  Go: '#3FA7B5',
  Swift: '#E8869A',
  Kotlin: '#A675DB',
  Java: '#C9B28F',
  Shell: '#A8B85A',
  CSS: '#D472B8',
  HTML: '#7480E0',
  'C++': '#8FA3B8',
  C: '#B58A6B',
  Ruby: '#C94F6D',
};

/**
 * Colour per language. Known languages use their fixed colour; the rest take
 * the first unused palette colour in rank order, then fall back to neutral.
 * `ranked` should be ordered by importance (repo count, descending).
 */
export function assignLanguageColors(ranked: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const lang of ranked) {
    const fixed = FIXED[lang];
    if (fixed) {
      out.set(lang, fixed);
      used.add(fixed);
    }
  }
  for (const lang of ranked) {
    if (out.has(lang)) continue;
    const free = PALETTE.find((c) => !used.has(c));
    out.set(lang, free ?? NEUTRAL);
    if (free) used.add(free);
  }
  return out;
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function parseHex(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function toHex({ r, g, b }: Rgb): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Linear blend of two hex colours; t=0 gives `a`, t=1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  return toHex({ r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t });
}

export const lighten = (hex: string, t: number): string => mix(hex, '#ffffff', t);
export const darken = (hex: string, t: number): string => mix(hex, '#000000', t);

/** Pull a colour toward its own grey, used for archived repos. */
export function desaturate(hex: string, t: number): string {
  const { r, g, b } = parseHex(hex);
  const grey = toHex({ r: (r + g + b) / 3, g: (r + g + b) / 3, b: (r + g + b) / 3 });
  return mix(hex, grey, t);
}
