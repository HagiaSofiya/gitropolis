/** What the title card says. Plain data, so the wording is testable without a canvas. */
export interface CardInfo {
  login: string;
  /** Buildings in the city. */
  repos: number;
  /** All public repos the account has; larger than `repos` when capped or forks are hidden. */
  totalRepos: number;
  commits: number;
  /** True when some counts are estimates, so the total is a floor rather than an exact figure. */
  estimated: boolean;
  weather: string;
  night: boolean;
}

const fmt = new Intl.NumberFormat('en-US');

export function cardLines(info: CardInfo): { title: string; stats: string; scene: string } {
  const repos =
    info.repos < info.totalRepos
      ? `${fmt.format(info.repos)} of ${fmt.format(info.totalRepos)} repos`
      : `${fmt.format(info.repos)} ${info.repos === 1 ? 'repo' : 'repos'}`;
  const commits = `${fmt.format(info.commits)}${info.estimated ? '+' : ''} commits`;
  return {
    title: info.login,
    stats: `${repos} · ${commits}`,
    scene: `${info.weather} ${info.night ? 'night' : 'day'}`,
  };
}

export function screenshotName(login: string): string {
  const safe = login.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'city';
  return `gitropolis-${safe}.png`;
}

/** The export resolution multiplier: never below 2, so the PNG is crisp even from a 1x display. */
export function exportScale(dpr: number): number {
  return Math.max(2, Math.min(3, dpr));
}

/** Height of the caption band under the captured view, in CSS px. */
export const BAND_H = 96;

const family = {
  display: '"Bricolage Grotesque", "Avenir Next", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, Menlo, monospace',
};

/**
 * Draws the title card as a caption band at `y`, `w` CSS px wide. It sits
 * under the view so it can never cover a building, and its text shrinks to
 * fit narrow screenshots.
 */
export function drawBand(ctx: CanvasRenderingContext2D, w: number, y: number, info: CardInfo): void {
  const { title, stats, scene } = cardLines(info);
  const pad = 20;
  ctx.save();
  ctx.fillStyle = '#0f1322';
  ctx.fillRect(0, y, w, BAND_H);
  ctx.fillStyle = '#2b3354';
  ctx.fillRect(0, y, w, 1);

  const measure = (font: string, text: string) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  const need = Math.max(measure(`700 30px ${family.display}`, title), measure(`500 12px ${family.mono}`, stats));
  const k = Math.min(1, (w - pad * 2) / need);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f2b84b';
  ctx.fillRect(pad, y + 16, 28, 3);
  ctx.fillStyle = '#98a0ba';
  ctx.font = `600 10px ${family.mono}`;
  ctx.fillText('GITROPOLIS', pad + 40, y + 21);
  ctx.textAlign = 'right';
  ctx.fillText(scene.toUpperCase(), w - pad, y + 21);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#efeadf';
  ctx.font = `700 ${30 * k}px ${family.display}`;
  ctx.fillText(title, pad, y + 56);
  ctx.font = `500 ${12 * k}px ${family.mono}`;
  ctx.fillText(stats, pad, y + 80);
  ctx.restore();
}

/** Appends the title band under a captured view and encodes the result as a PNG. */
export async function finishScreenshot(view: HTMLCanvasElement, scale: number, info: CardInfo): Promise<Blob> {
  // Make sure the display and mono faces have loaded, or the band would fall back to system fonts.
  try {
    await Promise.all([
      document.fonts.load('700 30px "Bricolage Grotesque"'),
      document.fonts.load('500 12px "JetBrains Mono"'),
    ]);
  } catch {
    // Offline or blocked: the fallback stack in the font strings still looks fine.
  }
  const out = document.createElement('canvas');
  out.width = view.width;
  out.height = view.height + Math.round(BAND_H * scale);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available.');
  ctx.drawImage(view, 0, 0);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawBand(ctx, view.width / scale, view.height / scale, info);
  return new Promise((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the PNG.'))), 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
