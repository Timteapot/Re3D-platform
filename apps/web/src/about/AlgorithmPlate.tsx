import "./algorithm-plate.css";
import { useId, useState, type CSSProperties } from "react";

type Stage = "poses" | "depth" | "surface";

const descriptions: Record<Stage, string> = {
  poses: "同一空间点 X 在两张照片上分别投影为 x₁ 和 x₂。两条视线在 X 处相交。浅青色三角形连接两个相机中心和空间点，圆弧标出视线的交会角。",
  depth: "校正后的双目截面。相距 B 的两个相机观察远近两点，焦距为 f。将左右像面的坐标原点对齐，近点的视差比远点大。图中 Z 标出远点的深度。",
  surface: "离散采样点连成三角网格。引线将选中的三角形连到左上方的放大图。点 p 沿平行于 v₁v₂ 的线段移动时，前两个顶点的权重变化，第三个权重保持不变。",
};

function Poses() {
  return <>
    <g className="plate-construction">
      <path d="M58 220 340 215 441 169M58 220l96-48 287-3M145 219l95-48m-5 46 95-47M105 197l286-5" />
    </g>
    <g className="pose-triangulation">
      <path className="pose-section" d="M83 218 251 52 366 210Z" />
      <path className="pose-baseline" d="M83 218 366 210" />
    </g>
    <g className="plate-plane">
      <path d="M101 126 83 218 101 165M173 156 83 218 173 195" />
      <path d="M295 143 366 210 295 181M365 118 366 210 365 156" />
    </g>
    <g className="plate-glass">
      <path d="M101 126l72 30v39l-72-30Z" />
      <path d="M295 143l70-25v38l-70 25Z" />
    </g>
    <g className="plate-film-axes">
      <path d="M119 153l36 15M137 151.5v18M312.5 155.75l35-12.5M330 140.5v18" />
    </g>
    <g className="plate-rays">
      <path className="plate-draw pose-ray-left" pathLength="1" d="M83 218 251 52" />
      <path className="plate-draw pose-ray-right" pathLength="1" d="M366 210 251 52" />
    </g>
    <g className="plate-ink-dots"><circle cx="83" cy="218" r="3.8"/><circle cx="366" cy="210" r="3.8"/></g>
    <g className="plate-points pose-observations">
      <circle className="pose-image-left" cx="140.12" cy="161.56" r="4.3" />
      <circle className="pose-image-right" cx="324.6" cy="153.12" r="4.3" />
      <g className="pose-intersection">
        <path className="pose-angle" d="M234 68.9a24 24 0 0 0 31.1 2.5" />
        <circle className="pose-target" cx="251" cy="52" r="9" />
        <circle cx="251" cy="52" r="4.2" />
      </g>
    </g>
    <g className="plate-reprojection" aria-hidden="true">
      <circle className="plate-to-left" cx="251" cy="52" r="3" />
      <circle className="plate-to-right" cx="251" cy="52" r="3" />
    </g>
    <g className="plate-label">
      <text className="plate-camera-label" x="83" y="242" textAnchor="middle">C₁</text>
      <text className="plate-camera-label" x="366" y="234" textAnchor="middle">C₂</text>
      <text className="pose-image-left" x="140.12" y="133" textAnchor="middle">x₁</text>
      <text className="pose-image-right" x="324.6" y="123" textAnchor="middle">x₂</text>
      <text x="265" y="51">X</text>
    </g>
  </>;
}

// In this diagram a world unit represents 1 cm, and an image unit represents
// 1 px. The optical axes stay parallel as the cameras move apart.
const focalLength = 40;
const baselineY = 174;
const imagePlaneY = baselineY - focalLength;
const rulerOrigin = 281;

function stereoPair(baseline: number) {
  const cameraLeft = 215 - baseline / 2;
  const cameraRight = 215 + baseline / 2;
  function project(x: number, depth: number) {
    const scale = focalLength / depth;
    const uLeft = (x - cameraLeft) * scale;
    const uRight = (x - cameraRight) * scale;
    return { x, y: baselineY - depth, depth, uLeft, uRight, disparity: (uLeft - uRight).toFixed(1) };
  }
  return { cameraLeft, cameraRight, farPoint: project(218, 128), nearPoint: project(194, 88) };
}
type StereoPair = ReturnType<typeof stereoPair>;

function DisparityGauge({ near, point, y }: { near?: boolean; point: StereoPair["farPoint"]; y: number }) {
  const leftImage = rulerOrigin + point.uLeft;
  const rightImage = rulerOrigin + point.uRight;
  return <g className={near ? "depth-near-gauge" : "depth-far-gauge"}>
    <text className="plate-note" x="195" y={y + 5} textAnchor="end">{near ? "近" : "远"}</text>
    <text className="plate-note depth-value" x="363" y={y + 5}>{point.disparity} px</text>
    <path className="depth-measure-bar" d={`M${rightImage} ${y}H${leftImage}m0 -3.5v7M${rightImage} ${y - 3.5}v7`} />
  </g>;
}

function Depth({ cameraLeft, cameraRight, farPoint, nearPoint }: StereoPair) {
  return <>
    <g className="plate-construction">
      <path strokeDasharray="3 5" d={`M${cameraLeft} 65v120M${cameraRight} 65v120M218 46H416M${cameraRight} 174H416`} />
    </g>
    <g className="plate-plane">
      <path d={`M${cameraLeft - 70} ${imagePlaneY}h140M${cameraRight - 70} ${imagePlaneY}h140`} />
      <path d={`M${cameraLeft} ${baselineY}l-6 9h12ZM${cameraRight} ${baselineY}l-6 9h12Z`} />
    </g>
    <g className="plate-rays depth-far-rays">
      <path className="plate-draw" pathLength="1" d={`M${cameraLeft} ${baselineY}L${farPoint.x} ${farPoint.y}`} />
      <path className="plate-draw" pathLength="1" d={`M${cameraRight} ${baselineY}L${farPoint.x} ${farPoint.y}`} />
    </g>
    <g className="plate-near">
      <g className="plate-near-rays">
        <path className="plate-draw" pathLength="1" d={`M${cameraLeft} ${baselineY}L${nearPoint.x} ${nearPoint.y}`} />
        <path className="plate-draw" pathLength="1" d={`M${cameraRight} ${baselineY}L${nearPoint.x} ${nearPoint.y}`} />
      </g>
      <g className="plate-ink-dots">
        <circle cx={cameraLeft + nearPoint.uLeft} cy={imagePlaneY} r="2.2"/>
        <circle cx={cameraRight + nearPoint.uRight} cy={imagePlaneY} r="2.2"/>
        <circle cx={nearPoint.x} cy={nearPoint.y} r="3.8"/>
      </g>
      <text className="plate-note" x="181" y="82" textAnchor="end">近点 {nearPoint.depth} cm</text>
    </g>
    <g className="plate-points depth-far-points">
      <circle cx={cameraLeft + farPoint.uLeft} cy={imagePlaneY} r="3.3"/>
      <circle cx={cameraRight + farPoint.uRight} cy={imagePlaneY} r="3.3"/>
      <circle cx={farPoint.x} cy={farPoint.y} r="4.8"/>
    </g>
    <g className="plate-measure">
      <path className="measure-baseline" d={`M${cameraLeft} 193H${cameraRight}m0 -4v8M${cameraLeft} 189v8`} />
      <path className="measure-depth" d="M412 46v128m-4-128h8m-8 128h8" />
      <path className="measure-focal" d="M25 134v40m-3-40h6m-6 40h6"/>
    </g>
    <g className="plate-label">
      <text x={(cameraLeft + cameraRight) / 2} y="213" textAnchor="middle">B</text>
      <text x="423" y="110" dominantBaseline="central">Z</text>
      <text x="17" y={(imagePlaneY + baselineY) / 2} textAnchor="end" dominantBaseline="central">f</text>
    </g>
    <text className="plate-note depth-far-name" x="229" y="43">远点 {farPoint.depth} cm</text>
    <g className="plate-disparity">
      <text className="plate-note" x="79" y="244">视差 <tspan className="plate-label">d</tspan></text>
      <g className="depth-ruler-axes">
        <path d="M210 229H350M210 249H350" />
        <path strokeDasharray="2 3" d={`M${rulerOrigin} 217v38`} />
        <text className="plate-note" x={rulerOrigin} y="267" textAnchor="middle">0</text>
      </g>
      <DisparityGauge point={farPoint} y={229} />
      <DisparityGauge near point={nearPoint} y={249} />
    </g>
  </>;
}

export function StereoDemo() {
  const [baseline, setBaseline] = useState(224);
  const pair = stereoPair(baseline);
  return <>
    <AlgorithmPlate stage="depth" pair={pair} />
    <label className="baseline-control">
      <span>相机间距 <i>B</i></span>
      <input type="range" min={148} max={240} step={2} value={baseline}
        aria-label="相机间距 B" aria-valuetext={`${baseline} 厘米，近点视差 ${pair.nearPoint.disparity} 像素，远点视差 ${pair.farPoint.disparity} 像素`}
        onChange={event => setBaseline(event.currentTarget.valueAsNumber)} />
      <span>{baseline} cm</span>
    </label>
  </>;
}

// Orthographic projection of a sampled height field. Adjacent cells share vertices.
const terrain = Array.from({ length: 6 }, (_, row) => Array.from({ length: 8 }, (_, col) => {
  const height = 72 * Math.exp(-((col - 4.3) ** 2 / 4.5 + (row - 2.2) ** 2 / 4)) + 13 * Math.sin(col * .9 + row * .45);
  return { xy: [Math.round(38 + col * 49 + row * 15), Math.round(151 + row * 15 - col * 7 - height)], height };
}));
const faces = terrain.slice(0, -1).flatMap((row, j) => row.slice(0, -1).flatMap((a, i) => {
  // The left edge stays as raw samples; the right becomes a shaded surface.
  if (i < 1 || (i === 1 && j % 2 === 0)) return [];
  const b = row[i + 1], c = terrain[j + 1][i + 1], d = terrain[j + 1][i];
  return [b, d].map((corner, triangle) => {
    // Estimate the normal of each drawn face from its two orthogonal slopes.
    const dx = triangle === 0 ? b.height - a.height : c.height - d.height;
    const dy = triangle === 0 ? c.height - b.height : d.height - a.height;
    const light = (dx * .35 - dy * .42 + 24) / Math.hypot(dx, dy, 32);
    return {
      column: i,
      outline: `M${a.xy}L${corner.xy} ${c.xy}Z`,
      fill: i >= 4 ? `hsl(182 37% ${Math.round(49 + 39 * light)}%)` : "none",
    };
  });
}));
const highlighted = [terrain[3][4].xy, terrain[3][5].xy, terrain[4][5].xy];
const insetFace = highlighted.map(([x, y]) => [
  56 + (x - highlighted[0][0]) * 1.8,
  51 + (y - highlighted[0][1]) * 1.8,
]);
// The leader links v2 to its enlarged counterpart, with a 45-degree elbow.
const leaderElbowX = highlighted[1][0] - (highlighted[1][1] - insetFace[1][1]);

function SurfaceFace({ vertices, detail = false }: { vertices: number[][]; detail?: boolean }) {
  const [v1, v2, v3] = vertices;
  const center = [0, 1].map(axis => (v1[axis] + v2[axis] + v3[axis]) / 3);
  // Every point on this parallel segment has v3 weight 1/3.
  const ends = [v1, v2].map(v => v.map((value, i) => (2 * value + v3[i]) / 3));
  const travel = {
    "--sample-x": `${(v2[0] - v1[0]) * .24}px`,
    "--sample-y": `${(v2[1] - v1[1]) * .24}px`,
  } as CSSProperties;
  return <g className={detail ? "plate-face surface-detail" : "plate-face"}>
    <polygon points={vertices.join(" ")} />
    {vertices.map(([x, y], i) => <circle className={`vertex-marker vertex-v${i+1}`} key={i} cx={x} cy={y} r={detail ? 5 : 3} />)}
    <path className="plate-iso-line" d={`M${ends[0]}L${ends[1]}`} />
    {detail && <g className="plate-label">
      <text x={v1[0] - 7} y={v1[1] - 5} textAnchor="end">v₁</text>
      <text x={v2[0]} y={v2[1] - 7} textAnchor="middle">v₂</text>
      <text x={v3[0] + 6} y={v3[1] + 3}>v₃</text>
    </g>}
    <g className="plate-sample" style={travel}>
      <circle cx={center[0]} cy={center[1]} r={detail ? 3.8 : 2.5} />
      {detail && <text className="plate-label" x={center[0] - 6} y={center[1] - 9}>p</text>}
    </g>
  </g>;
}

function Surface() {
  return <>
    <g className="plate-construction">
      <path d="M46 203 109 235 449 178m-403 25v-17m63 49v-15m340-42v-12" />
    </g>
    <g className="plate-mesh">{faces.map(face => <path key={face.outline} className="plate-draw"
      d={face.outline} pathLength="1" fill={face.fill} style={{ "--column": face.column } as CSSProperties} />)}</g>
    <g className="plate-ink-dots">{terrain.map((row, j) => <g key={j}>{row.map(({ xy: [x, y] }, i) =>
      <circle key={i} cx={x} cy={y} r={i < 3 ? 2.3 : 1.3} />)}</g>)}</g>
    <path className="surface-leader" d={`M${highlighted[1]}L${leaderElbowX} ${insetFace[1][1]}H${insetFace[1][0]}`} />
    <SurfaceFace vertices={highlighted} />
    <SurfaceFace vertices={insetFace} detail />
  </>;
}

export function AlgorithmPlate({ stage, pair }: { stage: "depth"; pair: StereoPair } | { stage: "poses" | "surface"; pair?: never }) {
  const id = useId();
  const inks = ["navy", "teal", "mesh"] as const;
  const paints = {
    "--navy-stroke": `url(#${id}-navy) var(--drawing-ink)`,
    "--teal-stroke": `url(#${id}-teal) var(--drawing-teal)`,
    "--mesh-stroke": `url(#${id}-mesh) var(--mesh-ink)`,
  } as CSSProperties;
  return <svg className={`algorithm-plate plate-${stage}`} viewBox="0 0 480 270" fill="none"
    role="img" aria-label={descriptions[stage]} focusable="false" style={paints}>
    <defs>
      {/* Fine graphite grain sits inside the path. A softer second scale
          varies pressure while preserving the centerline and both endpoints. */}
      <filter id={`${id}-grain`} filterUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
        <feTurbulence type="fractalNoise" baseFrequency=".94 1.07" numOctaves="2" seed="19" stitchTiles="stitch" />
        <feComponentTransfer result="grain">
          <feFuncA type="table" tableValues=".49 .53 .62 .76 .89 .96 .99 1" />
        </feComponentTransfer>
        <feTurbulence type="fractalNoise" baseFrequency=".074 .083" numOctaves="1" seed="7" stitchTiles="stitch" />
        <feComponentTransfer result="pressure">
          <feFuncA type="linear" slope=".24" intercept=".76" />
        </feComponentTransfer>
        <feComposite in="grain" in2="pressure" operator="in" result="coverage" />
        <feComposite in="SourceGraphic" in2="coverage" operator="in" />
      </filter>
      {inks.map(ink => <pattern key={ink} id={`${id}-${ink}`} width="48" height="48" patternUnits="userSpaceOnUse">
        <rect width="48" height="48" className={`graphite-${ink}`} filter={`url(#${id}-grain)`} />
      </pattern>)}
    </defs>
    {stage === "poses" ? <Poses /> : stage === "depth" ? <Depth {...pair} /> : <Surface />}
  </svg>;
}
