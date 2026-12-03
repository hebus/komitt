import { useId } from "react";
import { LOGO_COMET_POINTS, LOGO_HEAD, LOGO_RING_POINTS } from "../lib/logoShapes";

const RING_STYLE = { fill: "var(--logo)", stroke: "var(--logo)" } as const;
const COMET_STYLE = { fill: "var(--verm)", stroke: "var(--verm)" } as const;

/** The dev build's mark: the app icon with the comet and the background trading colours, i.e. an
 *  accent-coloured tile with the comet (tail and head) in the background colour. Same geometry as
 *  `komitt-dev-app-icon.svg`: the logo fills 88% of a rounded tile (1024px tile, logo at scale 9). */
const DEV_TILE = { x: -9.4, y: -7.9, size: 113.8, rx: 24.9 } as const;
const DEV_COMET_STYLE = { fill: "var(--bg)", stroke: "var(--bg)" } as const;

/** The Komitt logo, inline so it follows the theme (`--logo`, `--verm`). `dev` draws the dev build's mark. */
export function Logo({ size = 22, dev = false }: { size?: number; dev?: boolean }) {
  const comet = dev ? DEV_COMET_STYLE : COMET_STYLE;
  return (
    <svg
      viewBox={dev ? `${DEV_TILE.x} ${DEV_TILE.y} ${DEV_TILE.size} ${DEV_TILE.size}` : "0 0 100 100"}
      width={size}
      height={size}
      role="img"
      aria-label={dev ? "Komitt Dev" : "Komitt"}
      style={{ display: "block", flex: "none", overflow: "visible" }}
    >
      {dev && (
        <rect x={DEV_TILE.x} y={DEV_TILE.y} width={DEV_TILE.size} height={DEV_TILE.size} rx={DEV_TILE.rx} style={{ fill: "var(--verm)" }} />
      )}
      <polygon points={LOGO_RING_POINTS} style={RING_STYLE} strokeWidth={1.4} strokeLinejoin="round" />
      <polygon points={LOGO_COMET_POINTS} style={comet} strokeWidth={1.2} strokeLinejoin="round" />
      <circle cx={LOGO_HEAD.cx} cy={LOGO_HEAD.cy} r={LOGO_HEAD.r} style={{ fill: dev ? "var(--bg)" : "var(--verm)" }} />
    </svg>
  );
}

/** Loading animation (3.2 s loop). Reduced motion falls back to the static logo
 *  through the `.static` group (see styles/loader.css). */
export function KomittLoader({ size = 160 }: { size?: number }) {
  // Every copy needs its own mask ids, or two loaders on screen share one mask.
  const uid = useId().replace(/:/g, "");
  const ringMask = `kl-rm-${uid}`;
  const tailMask = `kl-tm-${uid}`;

  return (
    <div className="kl">
      <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label="Loading">
        <defs>
          <mask id={ringMask} maskUnits="userSpaceOnUse" x={-20} y={-20} width={140} height={140}>
            <path
              className="m-ring"
              pathLength={100}
              d="M74.09 23.25 A36 36 0 1 0 84.6 59.92"
              fill="none"
              stroke="#fff"
              strokeWidth={26}
            />
          </mask>
          <mask id={tailMask} maskUnits="userSpaceOnUse" x={-20} y={-20} width={140} height={140}>
            <path
              className="m-tail"
              pathLength={100}
              d="M9.5 83 Q43.5 51 80.5 36"
              fill="none"
              stroke="#fff"
              strokeWidth={30}
            />
          </mask>
        </defs>
        <g className="static">
          <polygon points={LOGO_RING_POINTS} style={RING_STYLE} strokeWidth={1.4} strokeLinejoin="round" />
          <polygon points={LOGO_COMET_POINTS} style={COMET_STYLE} strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={LOGO_HEAD.cx} cy={LOGO_HEAD.cy} r={LOGO_HEAD.r} style={{ fill: "var(--verm)" }} />
        </g>
        <g className="live kl-live">
          <g mask={`url(#${ringMask})`}>
            <polygon points={LOGO_RING_POINTS} style={RING_STYLE} strokeWidth={1.4} strokeLinejoin="round" />
          </g>
          <g className="m-shot">
            <g mask={`url(#${tailMask})`}>
              <polygon points={LOGO_COMET_POINTS} style={COMET_STYLE} strokeWidth={1.2} strokeLinejoin="round" />
            </g>
            <circle className="m-head" cx={0} cy={0} r={LOGO_HEAD.r} style={{ fill: "var(--verm)" }} />
          </g>
        </g>
      </svg>
    </div>
  );
}
