import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { CityLayout } from '../city/layout';
import { CityRenderer, type HoverInfo, type Insets } from '../render/CityRenderer';
import { exportScale, finishScreenshot, type CardInfo } from '../render/screenshot';
import { DAY_THEME, type Theme } from '../render/theme';
import { Tooltip, type TooltipInfo } from './Tooltip';

export interface CanvasHandle {
  zoomBy(factor: number): void;
  reset(): void;
  /** Exports the current view as a PNG with a title card. Resolves null if there is nothing to export. */
  screenshot(card: CardInfo): Promise<Blob | null>;
}

interface Props {
  layout: CityLayout | null;
  insets?: Insets;
  label: string;
  className?: string;
  /** Pan/zoom/hover/click/keyboard. Off for the decorative landing preview. */
  interactive?: boolean;
  /** Weather and time of day; defaults to a sunny day. */
  theme?: Theme;
  /** True until the first data arrives: shows the ghost skeleton city. */
  loading?: boolean;
  selectedId?: number | null;
  /** The repo focused through the accessible list; highlighted and scrolled into view. */
  focusedId?: number | null;
  tooltipFor?: (id: number) => TooltipInfo | null;
  onSelect?: (id: number | null) => void;
  ref?: Ref<CanvasHandle>;
}

export function CityCanvas({
  layout, insets, label, className, interactive = false, theme = DAY_THEME, loading = false,
  selectedId = null, focusedId = null, tooltipFor, onSelect, ref,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<CityRenderer | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const { top = 0, right = 0, bottom = 0, left = 0 } = insets ?? {};

  // The renderer outlives re-renders, so route callbacks through a ref to always call the latest ones.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const r = new CityRenderer(
      canvas,
      interactive ? { onHover: setHover, onSelect: (id) => onSelectRef.current?.(id) } : null,
    );
    renderer.current = r;
    const resize = () => r.resize();
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // devicePixelRatio changes when the window moves between displays or the page is zoomed.
    let mq: MediaQueryList | null = null;
    const onDpr = () => {
      resize();
      watchDpr();
    };
    function watchDpr() {
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener('change', onDpr, { once: true });
    }
    watchDpr();

    return () => {
      ro.disconnect();
      mq?.removeEventListener('change', onDpr);
      r.destroy();
      renderer.current = null;
    };
  }, [interactive]);

  // Effect order matters: insets and layout must be in place before centring on a building.
  useEffect(() => {
    renderer.current?.setInsets({ top, right, bottom, left });
  }, [top, right, bottom, left, interactive]);

  useEffect(() => {
    renderer.current?.setTheme(theme);
  }, [theme, interactive]);

  useEffect(() => {
    renderer.current?.setLayout(layout, loading);
  }, [layout, loading, interactive]);

  useEffect(() => {
    renderer.current?.setSelected(selectedId);
    if (selectedId !== null) renderer.current?.centerOn(selectedId);
  }, [selectedId, interactive]);

  useEffect(() => {
    renderer.current?.setHighlight(focusedId);
    if (focusedId !== null) renderer.current?.centerOn(focusedId);
  }, [focusedId, interactive]);

  useImperativeHandle(ref, () => ({
    zoomBy: (f) => renderer.current?.zoomBy(f),
    reset: () => renderer.current?.resetView(),
    screenshot: async (card) => {
      const r = renderer.current;
      if (!r) return null;
      const scale = exportScale(r.size.dpr);
      return finishScreenshot(r.capture(scale), scale, card);
    },
  }), []);

  const info = hover && tooltipFor ? tooltipFor(hover.id) : null;
  const hint = interactive
    ? `${label}. Arrow keys pan, plus and minus zoom, zero resets the view. The repository list below has the same content.`
    : label;

  return (
    <>
      <canvas
        ref={canvasRef}
        className={className}
        // "application" tells screen readers to pass arrow keys through to the map instead of reading mode.
        role={interactive ? 'application' : 'img'}
        aria-roledescription={interactive ? 'interactive city map' : undefined}
        aria-label={hint}
        tabIndex={interactive ? 0 : -1}
      />
      {info && hover && (
        <Tooltip info={info} x={hover.x} y={hover.y} canvasWidth={canvasRef.current?.clientWidth ?? 0} />
      )}
    </>
  );
}
