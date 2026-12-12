import { useId } from "react";
import type { RouteName } from "../jobs/branches";

// The three local planes share the same eaves and ridge in the axonometric view.
const front = "matrix(1 -.31 0 1 239 152)";
const side = "matrix(1 .43 0 1 239 152)";
const roof = "matrix(1 -.31 .75 1.2891667 194 74.65)";

function House() {
  return (
    <g className="drawing-house" strokeLinejoin="round">
      <g transform={front}>
        <path className="wall" d="M0 0H160V94H0Z" />
        <path className="trim" d="M0 4H160M0 46H160M0 49H160M0 89H160" />
        {[0, 43].map(y => (
          <g key={y} transform={`translate(0 ${y})`}>
            {[12, 43, 74, 105, 136].map(x => (
              <g key={x} transform={`translate(${x} 13)`}>
                <path className="glass" d="M0 0H13V24H0Z" />
                <path className="trim" d="M-2 26H15M6.5 0V24M0 8H13" />
              </g>
            ))}
          </g>
        ))}
      </g>
      <g transform={side}>
        <path className="gable" d="M-90 94V0L-45 -58L0 0V94Z" />
        <path className="trim" d="M-90 4H0M-90 46H0M-90 49H0M-90 89H0" />
        <path className="glass" d="M-55 94V65a10 10 0 0 1 20 0V94Z"/>
        <path className="trim" d="M-55 66H-35M-45 66V94" />
        <circle className="glass" cx="-45" cy="-20" r="8" />
        <path className="trim" d="M-53 -20H-37M-45 -28V-12" />
        {[-79, -51, -23].map(x => (
          <path key={x} className="glass" transform={`translate(${x} 13)`} d="M0 0H12V24H0ZM0 8H12M6 0V24" />
        ))}
      </g>
      <g transform={roof}>
        <path className="roof" d="M-4 0H164V60H-4Z" />
        <path className="trim" d="M-4 3H164M-4 57H164M-4 20H164M-4 40H164" />
        <path className="trim" d="M8 3V57M24 3V57M40 3V57M56 3V57M72 3V57M88 3V57M104 3V57M120 3V57M136 3V57M152 3V57" />
      </g>
    </g>
  );
}

function Geometry({ camera }: { camera: string }) {
  return (
    <>
      <use className="drawing-camera" href={camera} transform="translate(54 183) rotate(-14)" />
      <use className="drawing-camera" href={camera} transform="translate(494 133) rotate(168)" />
      <use className="drawing-camera" href={camera} transform="translate(392 260) rotate(-132)" />
      <House />
      <g className="projection-rays">
        <path pathLength="1" d="M54 183L194 112.65M54 183L319.5 140" />
        <path pathLength="1" d="M494 133L194 112.65M494 133L319.5 140" />
        <path pathLength="1" d="M392 260L194 112.65M392 260L319.5 140" />
      </g>
      <g className="drawing-markers">
        <circle cx="194" cy="112.65" r="4" /><circle cx="319.5" cy="140" r="4" />
      </g>
    </>
  );
}

// Match the same ridge, window and door features after projecting each view.
const features = [[194, 74.65], [319.5, 140], [194, 198.65]];
const leftView = [.78, 0, 0, .78, -83, 52] as const;
const rightView = [.72, 0, -.14, .81, 252, 37] as const;

function project([a, b, c, d, e, f]: readonly number[], x: number, y: number) {
  return [a * x + c * y + e, b * x + d * y + f];
}

function Matches() {
  return (
    <>
      <g className="drawing-view">
        <rect x="23" y="40" width="220" height="210" />
        <rect x="317" y="40" width="220" height="210" />
      </g>
      <g transform={`matrix(${leftView})`}><House /></g>
      <g transform={`matrix(${rightView})`}><House /></g>
      {features.map(([x, y], index) => {
        const left = project(leftView, x, y);
        const right = project(rightView, x, y);
        return (
          <g key={y} className="projection-rays">
            <path pathLength="1" d={`M${left}L${right}`} style={{ animationDelay: `${120 + index * 110}ms` }} />
            {[left, right].map(point => (
              <g key={point[0]} className="drawing-markers" transform={`translate(${point})`}
                style={{ animationDelay: `${(point === left ? 50 : 480) + index * 110}ms` }}>
                <rect x="-8" y="-8" width="16" height="16" fill="none" stroke="currentColor" />
                <circle r="3" />
              </g>
            ))}
          </g>
        );
      })}
    </>
  );
}

function Mesh({ id }: { id: string }) {
  return (
    <>
      <g opacity=".36"><House /></g>
      <g fill={`url(#${id}-cloud)`}>
        <path transform={front} d="M0 0H160V94H0Z" />
        <path transform={roof} d="M0 0H160V60H0Z" />
        <path transform={side} d="M-90 94V0L-45 -58L0 0V94Z" />
      </g>
      <g clipPath={`url(#${id}-cut)`}>
        <g className="drawing-mesh" fill={`url(#${id}-mesh)`}>
          <path transform={front} d="M0 0H160V94H0Z" />
          <path transform={roof} d="M0 0H160V60H0Z" />
        </g>
      </g>
    </>
  );
}

function Depth() {
  return (
    <>
      <g className="drawing-layers">
        <g transform="translate(-73 -12)"><House /></g>
        <g transform="translate(-28 -5)"><House /></g>
      </g>
      <g className="drawing-depth" transform="translate(28 5)"><House /></g>
    </>
  );
}

export function RouteDrawing({ route }: { route: RouteName }) {
  const id = useId();
  return (
    <svg className="route-drawing" viewBox="0 0 560 284" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <g id={id + "-camera"}>
          <path d="M0 0L39 -21V21ZM39 -21L46 -16V25L39 21M0 0L46 -16M0 0L46 25" />
          <path d="M39 -21L46 -16V25L39 21Z" fill="currentColor" opacity=".3" />
          <circle r="4" fill="currentColor" />
        </g>
        <pattern id={id + "-mesh"} width="16" height="30" patternUnits="userSpaceOnUse">
          <path d="M0 0H16L8 15L0 0M0 15H16M0 30L8 15L16 30H0" stroke="currentColor" strokeWidth=".85" />
        </pattern>
        <pattern id={id + "-cloud"} width="16" height="30" patternUnits="userSpaceOnUse" x="-4" y="-4">
          <path d="M4 4h.01M12 19h.01" stroke="currentColor" strokeLinecap="round" strokeWidth="3.2" />
        </pattern>
        <clipPath id={id + "-cut"}><path d="M265 0H480V270H202Z" /></clipPath>
      </defs>
      <g className="drawing-datum">
        <path d="M12 25V12H25M535 12H548V25M12 259V272H25M535 272H548V259" />
        <path strokeDasharray="3 5" d="M280 6V278M6 142H554" />
      </g>
      {route !== "B-v2" && (
        <g className="drawing-ground">
          <path d="M99 209L302 146L444 207L241 270Z" />
          <path strokeDasharray="3 4" d="M64 193L240 269L472 197M86 230L316 159M199 139L432 240" />
        </g>
      )}
      <g key={route} className="drawing-subject">
        {route === "A-v4" && <Geometry camera={`#${id}-camera`} />}
        {route === "B-v2" && <Matches />}
        {route === "C" && <Mesh id={id} />}
        {route === "DA3-Large-1.1" && <Depth />}
      </g>
    </svg>
  );
}
