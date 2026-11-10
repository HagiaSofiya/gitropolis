import type { RefObject } from 'react';
import type { CanvasHandle } from './CityCanvas';

/** On-screen equivalents of the wheel, pinch and keyboard shortcuts, for mouse-only and touch users. */
export function ZoomControls({ handle, bottom }: { handle: RefObject<CanvasHandle | null>; bottom: number }) {
  return (
    <div className="zoom" role="group" aria-label="Map zoom" style={{ bottom: bottom + 12 }}>
      <button type="button" className="ghost" onClick={() => handle.current?.zoomBy(1.4)} aria-label="Zoom in">
        +
      </button>
      <button type="button" className="ghost" onClick={() => handle.current?.zoomBy(1 / 1.4)} aria-label="Zoom out">
        −
      </button>
      <button type="button" className="ghost" onClick={() => handle.current?.reset()} aria-label="Fit whole city">
        Fit
      </button>
    </div>
  );
}
