import { useId, type CSSProperties } from "react";
import OpeningLatches from "./OpeningLatches";
import mobileCircuit from "./opening-circuit.svg?url&no-inline";

type Half = "upper" | "lower";
type Run = readonly [path: string, wave: number, reverse?: boolean];

// Each open conductor starts at its own terminal. Paired runs can carry
// light in opposite directions without reversing the printed geometry.
const circuits: Record<Half, readonly Run[]> = {
  upper: [
    ["M-22 236h168v-49h97v-50h128", 0],
    ["M257 150h-28v50H155v48H-22", 4],
    ["M-22 262h190v-49h50", 2, true],
    ["M1078 69h109l24 24h233", 2, true],
    ["M1062 81h118l24 24h51", 4],
    ["M1077 93h97l32 32h238", 0, true],
    ["M978 171h100v-42h79", 1],
    ["M1044 180h44v-42h44", 3, true],
    ["M702 78h128v-19h176v18h55", 0],
    ["M803 86h39v-16h112", 4, true],
    ["M1229 289h76l29-29h110", 3],
    ["M1215 301h94l29-29h106", 1, true],
  ],
  lower: [
    ["M-14 710H89l38-38h106l30-30h84", 1],
    ["M-14 721H94l38-38h107l30-30h55", 4, true],
    ["M-14 732H99l38-38h113l30-30h69", 2],
    ["M191 812h92l48-48h94l35-35h107", 3, true],
    ["M190 824h98l48-48h96l34-34h67", 0],
    ["M177 836h116l48-48h97l33-33h85", 4, true],
    ["M568 871h76v-28h93v-19h40", 2],
    ["M1167 705h91v36h86", 0, true],
    ["M1107 692h166v36h101", 3],
    ["M1273 672h81v-49h69", 1, true],
  ],
};
const guides: Record<Half, readonly Run[]> = {
  upper: [
    ["M0 114H493", 2], ["M578 114h862", 4, true], ["M421 294h665", 1],
    ["M169 0v342", 3], ["M417 0v163", 0, true], ["M1027 0v296", 2, true],
  ],
  lower: [
    ["M0 646h590", 0], ["M687 646h753", 3, true], ["M0 811h860", 1, true],
    ["M169 471v429", 2, true], ["M417 775v125", 3], ["M1027 347v553", 4],
  ],
};
const orbits = [
  { r: 331, scale: "169 8 75 6 96 6", angle: 0, wave: 0, reverse: false, start: 222 },
  { r: 392, scale: "86 19 120 15 107 13", angle: 29, wave: 1, reverse: true, start: 66 },
  { r: 451, scale: "78 65 66 41 74 36", angle: 53, wave: 2, reverse: false, start: 157 },
];
const registers = [[417, 114], [1027, 114], [169, 294], [417, 646], [1288, 646], [1027, 811]];
const tickAngles = Array.from({ length: 13 }, (_, index) => index * 1.75);
const mobileWaves = [1, 4, 0, 3, 1, 2, 4, 1, 3];

function Signal({ href, wave, reverse, kind = "wire", angle }: {
  href: string; wave: number; reverse?: boolean; kind?: "wire" | "guide" | "orbit"; angle?: number;
}) {
  return <g className={`plan-signal ${kind === "orbit" ? "signal-orbit" : "signal-run"} signal-${kind}-track`}
    data-reverse={reverse || undefined} style={{ "--wave": wave } as CSSProperties}
    transform={angle === undefined ? undefined : `rotate(${angle})`}>
    <use className="signal-halo" href={href} />
    <use className="signal-ink" href={href} />
  </g>;
}

// Both leaves use the same full-size coordinate system, split at y=450.
// Their circles share phase so the moving arc crosses the seam continuously.
function OpeningDrawing({ half }: { half: Half }) {
  const id = useId();
  return (
    <svg className="opening-drawing" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice"
      fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
      <g className="plan-guides">
        <path d="M0 114H493m85 0h862M0 294h283m138 0h665m94 0h260M0 646h590m97 0h753M0 811h860m113 0h467" />
        <path d="M169 0v342m0 129v429M417 0v163m0 70v491m0 51v125M1027 0v296m0 51v553M1288 0v253m0 75v572" />
      </g>
      <defs>
        {guides[half].map(([d], index) => <path key={d} id={`${id}-guide-${index}`} d={d} pathLength="100" />)}
        {orbits.map(({ r }) => <circle key={r} id={`${id}-orbit-${r}`} r={r} pathLength="360" />)}
      </defs>
      {guides[half].map(([d, wave, reverse], index) =>
        <Signal key={d} href={`#${id}-guide-${index}`} kind="guide" wave={wave} reverse={reverse} />)}
      <g className="plan-orbits" transform="translate(796 450)">
        {orbits.map(({ r, scale, angle }) =>
          <use key={r} href={`#${id}-orbit-${r}`} strokeDasharray={scale} transform={`rotate(${angle})`} />)}
      </g>
      <g transform="translate(796 450)">
        {orbits.map(({ r, wave, reverse, start }) =>
          <Signal key={r} href={`#${id}-orbit-${r}`} kind="orbit" angle={start} wave={wave} reverse={reverse} />)}
      </g>
      <g className="plan-traces">
        {circuits[half].map(([d], index) => <path key={d} id={`${id}-wire-${index}`} d={d} pathLength="100" />)}
        {half === "upper" ? <path d="M36 362h93m-93 7h65" /> : <path d="M1246 550h151m-151 7h89m-89 7h42" />}
      </g>
      {circuits[half].map(([d, wave, reverse], index) =>
        <Signal key={d} href={`#${id}-wire-${index}`} wave={wave} reverse={reverse} />)}
      <g className="plan-pads">
        <circle cx="375" cy="137" r="4"/><circle cx="1065" cy="77" r="4"/>
        <circle cx="1153" cy="129" r="4"/><circle cx="350" cy="642" r="3"/>
        <circle cx="571" cy="729" r="4"/><circle cx="560" cy="755" r="4"/>
      </g>
      <g className="plan-registers">
        {registers.map(([x, y]) => <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <path d="M-6 0H6M0-6V6" />
          {((x === 1027 && y === 114) || (x === 417 && y === 646)) && <circle r="10" />}
        </g>)}
      </g>
      <g className="plan-index" transform="translate(796 450)">
        <circle r="331" pathLength="360" strokeDasharray="21 73 13 98 16 139" transform="rotate(-90)" />
        {tickAngles.map((angle, i) => <path key={angle} transform={`rotate(${angle})`}
          d={i % 4 === 0 ? "M0 -341v10" : "M0 -337v6"} />)}
      </g>
    </svg>
  );
}

// This inset brings the same printed PCB artwork inside the portrait crop.
function PortraitCircuit() {
  return <svg className="opening-circuit-inset" viewBox="0 0 600 250"
    fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
    <use href={`${mobileCircuit}#inset-plan`} className="inset-print" />
    {mobileWaves.map((wave, index) => <Signal key={index} href={`${mobileCircuit}#wire-${index}`}
      wave={wave} reverse={index % 2 !== 0} />)}
  </svg>;
}

export function OpeningDoorLeaf({ half }: { half: Half }) {
  return <span className={`opening-door-leaf door-leaf-${half}`}>
    <OpeningDrawing half={half} />
    <PortraitCircuit />
    <OpeningLatches half={half} />
  </span>;
}
