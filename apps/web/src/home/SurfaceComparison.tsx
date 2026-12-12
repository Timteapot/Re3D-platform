import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ActionArrow } from "../components/ActionArrow";
import { reconstruction } from "./exhibits";
import "./surface-comparison.css";

const presets = [
  { name: "灰模", split: 100 },
  { name: "对比", split: 50 },
  { name: "贴图", split: 0 },
];

// Both 1200 × 900 renders share a camera. At 2× the origins centre the
// upper eaves (636, 234) and the approach to the steps (444, 675).
const views = [
  { name: "全图", origin: "50% 50%", zoom: 1 },
  { name: "屋檐", origin: "56% 2%", zoom: 2 },
  { name: "台阶", origin: "24% 100%", zoom: 2 },
];

export default function SurfaceComparison({ onViewModel }: { onViewModel?: () => void }) {
  const [clay, setClay] = useState(50);
  const [view, setView] = useState(views[0]);
  const figure = useRef<HTMLElement>(null);
  const [demo, setDemo] = useState(true);
  const takeControl = () => setDemo(false);

  useEffect(() => {
    const panel = figure.current;
    if (!demo || !panel || typeof IntersectionObserver === "undefined") return;
    const motion = window.matchMedia?.("(prefers-reduced-motion: no-preference) and (forced-colors: none) and (prefers-contrast: no-preference)");
    if (!motion?.matches) return;
    let frame = 0;
    let start: number | undefined;
    const stop = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        setClay(50);
      }
      setDemo(false);
    };
    function sweep(time: number) {
      start ??= time;
      const t = Math.min((time - start) / 1500, 1);
      // The envelope brings the divider to rest with zero velocity at both ends.
      setClay(Math.round(50 + 23 * Math.sin(t * Math.PI) * Math.sin(t * 2 * Math.PI)));
      if (t < 1) frame = requestAnimationFrame(sweep);
      else setDemo(false);
    }
    // Wait until the grip is fully in view, below the route illustrations.
    const threshold = .6;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < threshold && frame) stop();
      if (entry.intersectionRatio >= threshold && !frame && !document.hidden) {
        frame = requestAnimationFrame(sweep);
      }
    }, { threshold });
    const images = Array.from(panel.querySelectorAll("img"));
    const ready = () => {
      if (images.every(image => image.complete && image.naturalWidth)) observer.observe(panel);
    };
    for (const image of images) image.addEventListener("load", ready);
    ready();
    motion.addEventListener("change", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      for (const image of images) image.removeEventListener("load", ready);
      motion.removeEventListener("change", stop);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [demo]);

  return (
    <section className="surface-comparison" id="surface-study" aria-labelledby="comparison-title">
      <div className="comparison-layout page">
        <header className="comparison-intro" onFocus={takeControl}>
          <div className="comparison-source">
            <a href={reconstruction.href} aria-label={`${reconstruction.name} 数据来源`}>
              <span lang="en">{reconstruction.name}</span> <span aria-hidden="true">↗</span>
            </a>
            <span>C 路线 · 187 张合成视图</span>
          </div>
          <h2 id="comparison-title">灰模与贴图</h2>
          <p id="comparison-help">拖动分界线，或用方向键调整。</p>
          <div className="comparison-presets" role="group" aria-label="表面显示方式">
            {presets.map(({ name, split }) => (
              <button key={name} type="button" aria-controls="comparison-view"
                aria-pressed={split === 50 ? clay > 0 && clay < 100 : clay === split}
                onClick={() => { takeControl(); setClay(split); }}>
                <span aria-hidden="true" className="comparison-swatch" />
                {name}
              </button>
            ))}
          </div>
          <div className="comparison-details" role="group" aria-label="查看局部">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
              strokeWidth="1.5" aria-hidden="true" focusable="false">
              <circle cx="8" cy="8" r="6" />
              <path d="m12.5 12.5 5.5 5.5M5 8h6M8 5v6" />
            </svg>
            {views.map(detail => (
              <button key={detail.name} type="button" aria-controls="comparison-view" aria-pressed={detail === view}
                onClick={() => { takeControl(); setView(detail); }}>
                {detail.name}{detail.zoom > 1 && <span>2×</span>}
              </button>
            ))}
          </div>
          {onViewModel && (
            <button className="comparison-model" type="button" onClick={() => { takeControl(); onViewModel(); }}>
              查看完整模型 <ActionArrow />
            </button>
          )}
        </header>
        <figure className="comparison-figure" id="comparison-view" ref={figure}
          style={{ "--split": `${clay}%`, "--zoom": view.zoom, "--detail-origin": view.origin } as CSSProperties}>
          <div className="comparison-window" data-single={clay === 0 || clay === 100 || undefined}>
            <div className="comparison-pane comparison-texture">
              <img src="/visuals/palace187-texture.webp" width="1200" height="900" loading="lazy" decoding="async"
                alt="Palace187 楼阁的瓦顶、木窗和台阶纹理" draggable={false} />
            </div>
            <div className="comparison-pane comparison-clay">
              <img src="/visuals/palace187-clay.webp" width="1200" height="900" loading="lazy" decoding="async"
                alt="同一楼阁的灰模，显示屋檐和台阶的几何起伏" draggable={false} />
            </div>
            <span className="comparison-line" aria-hidden="true" />
            <span className="comparison-grip" aria-hidden="true"><i /><i /></span>
            <input className="comparison-slider" type="range" min="0" max="100" step="1" value={clay}
              aria-label="灰模显示比例" aria-describedby="comparison-help" aria-valuetext={`灰模 ${clay}%，贴图 ${100 - clay}%`}
              onPointerDown={takeControl} onFocus={takeControl}
              onChange={(event) => {
                takeControl();
                setClay(event.currentTarget.valueAsNumber);
              }} />
          </div>
          <figcaption aria-hidden="true">
            <span>灰模 <b>{clay}%</b></span>
            <span className="comparison-scale" />
            <span>贴图 <b>{100 - clay}%</b></span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
