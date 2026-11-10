import { useEffect, useState, type RefObject } from 'react';

/** Live height (CSS px) of an element, used to tell the renderer how much of the canvas is covered by UI. */
export function useElementHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    setHeight(Math.round(el.getBoundingClientRect().height));
    return () => ro.disconnect();
  }, [ref]);
  return height;
}
