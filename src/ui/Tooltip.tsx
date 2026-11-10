export interface TooltipInfo {
  name: string;
  language: string | null;
  color: string;
  commits: number;
  exact: boolean;
  archived: boolean;
}

interface Props {
  info: TooltipInfo;
  /** Pointer position in CSS px relative to the canvas. */
  x: number;
  y: number;
  /** Canvas width, used to flip the tooltip to the left near the right edge. */
  canvasWidth: number;
}

const WIDTH_ESTIMATE = 240;

/** Mouse-only convenience: the hidden repo list and side panel carry the same information for everyone else. */
export function Tooltip({ info, x, y, canvasWidth }: Props) {
  const flip = x > canvasWidth - WIDTH_ESTIMATE;
  return (
    <div
      className="tooltip"
      aria-hidden="true"
      style={{
        left: x,
        top: y,
        transform: `translate(${flip ? 'calc(-100% - 14px)' : '14px'}, 14px)`,
      }}
    >
      <strong>{info.name}</strong>
      <span>
        <i style={{ background: info.color }} />
        {info.language ?? 'No language'} · {info.exact ? '' : '~'}
        {info.commits.toLocaleString('en-US')} commits{info.archived ? ' · archived' : ''}
      </span>
    </div>
  );
}
