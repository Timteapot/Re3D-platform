import { useState, type ReactNode } from "react";
import { ROUTES, ROUTE_INFO } from "../jobs/branches";
import { AlgorithmPlate, StereoDemo } from "./AlgorithmPlate";
import { AlgorithmGlyph } from "./AlgorithmGlyph";
import { revealAlgorithms } from "./algorithmEntry";

function FormulaSymbol({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  // Keep the pointer target on the baseline while the glyph briefly lifts.
  return <i data-symbol={name} role="term" tabIndex={0} aria-label={label}><span>{children}</span></i>;
}

function DepthRoutes() {
  return (
    <details className="algorithm-routes">
      <summary>各条路线怎样估计深度？</summary>
      <p>普通任务默认使用 A-v4、B-v2 和 C。选型任务默认加入 DA3-Large-1.1，供同组照片对照。</p>
      <dl>{ROUTES.map(route => <div key={route}>
        <dt>{route} · {ROUTE_INFO[route].method}</dt><dd>{ROUTE_INFO[route].detail}</dd>
      </div>)}</dl>
    </details>
  );
}

const steps = [
  {
    stage: "poses",
    title: ["找回相机", "的位置"],
    legend: ["相机与像面", "投影射线"],
    observation: <>换个角度拍摄，同一个<span className="algorithm-glyph-phrase">窗角<AlgorithmGlyph stage="poses" /></span>会落在照片的不同位置。</>,
    explanation: "COLMAP 匹配两张照片中的特征，再一起调整相机位姿和空间点，让空间点投回照片时尽量贴近观测位置。",
    formula: <><FormulaSymbol name="image" label="像点 x">x</FormulaSymbol> ∼ <i>K</i>(<i>R</i><FormulaSymbol name="world" label="空间点 X">X</FormulaSymbol> + <i>t</i>)</>,
    spoken: "像点 x 与 K 乘以括号 R X 加 t 成比例",
    key: "空间点 X 经旋转 R、平移 t 和相机内参 K 投到像点 x。符号 ∼ 表示齐次坐标成比例。",
  },
  {
    stage: "depth",
    title: ["从视差", "读出远近"],
    legend: ["近点视线", "远点视线"],
    observation: <>相机横移时，近处的<span className="algorithm-glyph-phrase">窗框<AlgorithmGlyph stage="depth" /></span>比远处的墙面在画面中移动得更多。</>,
    explanation: "在校正后的双目图像中，同一点的水平位置差称为视差。下图用两台相机解释这个关系，实际重建会综合多个视角估计深度。",
    formula: <><FormulaSymbol name="depth" label="深度 Z">Z</FormulaSymbol> = <span className="math-fraction">
      <span><FormulaSymbol name="focal" label="焦距 f">f</FormulaSymbol>{" "}<FormulaSymbol name="baseline" label="相机间距 B">B</FormulaSymbol></span>
      <FormulaSymbol name="disparity" label="视差 d">d</FormulaSymbol></span></>,
    spoken: "深度 Z 等于焦距 f 乘以基线 B 除以视差 d",
    key: "拖动滑块改变相机间距 B。图中焦距 f 固定为 40 像素，间距越大，同一点的视差 d 越大。间距固定时，视差越大，深度 Z 越小。",
  },
  {
    stage: "surface",
    title: ["让离散的点", "成为表面"],
    legend: ["离散采样点", "局部三角面"],
    observation: "把不同视角的深度样本放到同一坐标系，就得到物体表面的稠密点云。",
    explanation: <>OpenMVS 从点云重建<span className="algorithm-glyph-phrase">三角网格<AlgorithmGlyph stage="surface" /></span>，再从能看见各个面的照片中选取纹理，把窗框边缘和墙面颜色带回表面。</>,
    formula: <><FormulaSymbol name="sample" label="三角面内的点 p">p</FormulaSymbol> = <span className="math-term">α<FormulaSymbol name="v1" label="顶点 v₁">v<sub>1</sub></FormulaSymbol></span>{" "}
      <span className="math-term">+ β<FormulaSymbol name="v2" label="顶点 v₂">v<sub>2</sub></FormulaSymbol></span>{" "}
      <span className="math-term">+ γ<FormulaSymbol name="v3" label="顶点 v₃">v<sub>3</sub></FormulaSymbol></span></>,
    spoken: "三角面内的点 p 是三个顶点的加权和",
    key: "一个三角面上的位置 p 由三个顶点加权得到。权重 α、β、γ 均非负，且总和为 1。",
  },
] as const;

export function AlgorithmStory() {
  const [paused, setPaused] = useState(false);
  return (
    <section className="algorithm-story" id="core-algorithms" tabIndex={-1} ref={revealAlgorithms}
      aria-labelledby="algorithm-title" data-paused={paused || undefined}>
      <header className="algorithm-heading">
        <h2 id="algorithm-title"><span className="section-index" aria-hidden="true">02</span>核心算法说明</h2>
        <button className="algorithm-playback" type="button" onClick={() => setPaused(previous => !previous)}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
            <path d={paused ? "M4 2.3 13 8l-9 5.7Z" : "M3.5 2.5h3v11h-3zm6 0h3v11h-3z"} />
          </svg>
          {paused ? "继续循环演示" : "暂停循环演示"}
        </button>
      </header>
      {steps.map(step => (
        <article className="algorithm-step" data-stage={step.stage} key={step.stage} aria-labelledby={`algorithm-${step.stage}`}>
          <div className="algorithm-copy">
            <h3 id={`algorithm-${step.stage}`}>{step.title.map(part => <span key={part}>{part}</span>)}</h3>
            <p><strong className="algorithm-observation">{step.observation}</strong>{step.explanation}</p>
          </div>
          <div className="algorithm-plate-slot">
            <figure className="algorithm-illustration">
              {step.stage === "depth" ? <StereoDemo /> : <AlgorithmPlate stage={step.stage} />}
              <figcaption className="algorithm-legend">
                <span>{step.legend[0]}</span><span>{step.legend[1]}</span>
              </figcaption>
            </figure>
          </div>
          <div className="algorithm-equation">
            <p className="algorithm-formula" role="math" aria-label={step.spoken}>{step.formula}</p>
            <p className="algorithm-key">{step.key}</p>
            {step.stage === "depth" && <DepthRoutes />}
          </div>
        </article>
      ))}
    </section>
  );
}
