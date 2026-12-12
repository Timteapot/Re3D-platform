import { useEffect, useRef, useState } from "react";
import { ROUTES, ROUTE_INFO, type RouteName } from "../jobs/branches";
import { RouteDrawing } from "./RouteDrawing";
import "./route-catalogue.css";

const captions: Record<RouteName, string> = {
  "A-v4": "多视角几何预测与尺度校准",
  "B-v2": "跨视角匹配与深度估计",
  C: "点云融合与网格重建",
  "DA3-Large-1.1": "相机位姿引导的分批深度估计",
};

function shortName(id: RouteName) {
  return id === "DA3-Large-1.1" ? "DA3" : id;
}

function revealCatalogue(section: HTMLElement | null) {
  if (!section || typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) entry.target.setAttribute("data-visible", "");
      else entry.target.removeAttribute("data-visible");
    }
  });
  for (const item of section.querySelectorAll(".route-figure, .catalogue-list")) observer.observe(item);
  return () => observer.disconnect();
}

export default function RouteCatalogue() {
  const [route, setRoute] = useState<RouteName>(ROUTES[0]);
  const [preview, setPreview] = useState<RouteName>();
  const hover = useRef<{ id: RouteName; timer: number } | null>(null);
  const shown = preview ?? route;
  function cancelHover() {
    if (hover.current) window.clearTimeout(hover.current.timer);
    hover.current = null;
  }
  useEffect(() => cancelHover, []);
  function restore() {
    cancelHover();
    setPreview(undefined);
  }
  function previewRoute(id: RouteName) {
    if (hover.current?.id === id) return;
    cancelHover();
    if (route === id) {
      setPreview(undefined);
      return;
    }
    // Crossing the list on the way to the diagram should not restart every drawing.
    hover.current = { id, timer: window.setTimeout(() => setPreview(id), 120) };
  }

  return (
    <section className="route-catalogue page" id="routes" aria-labelledby="catalogue-title" ref={revealCatalogue}>
      <header className="catalogue-intro">
        <h2 id="catalogue-title">重建路线</h2>
        <dl className="catalogue-modes">
          <div><dt>普通任务</dt><dd>A-v4、B-v2、C</dd></div>
          <div><dt>选型任务</dt><dd>默认加入 DA3</dd></div>
        </dl>
        <a className="catalogue-comparison-link" href="#surface-study">对照灰模与贴图 <span aria-hidden="true">↓</span></a>
      </header>

      <figure className="route-figure" id="route-illustration">
        <RouteDrawing route={shown} />
        <figcaption><b lang="en">{shortName(shown)}</b>{captions[shown]}</figcaption>
      </figure>
      <div className="catalogue-list" role="radiogroup" aria-label="路线示意图"
        onPointerLeave={restore} onPointerCancel={restore} onKeyDown={restore} onFocus={restore}>
        {ROUTES.map(id => (
          <label key={id} className="catalogue-choice" data-preview={id === preview || undefined}
            onPointerMove={event => {
              if (event.pointerType === "mouse" && event.buttons === 0) previewRoute(id);
            }}>
            <input type="radio" name="route-illustration" value={id} checked={id === route}
              onChange={() => { restore(); setRoute(id); }} aria-controls="route-illustration"
              aria-label={`${shortName(id)} · ${ROUTE_INFO[id].method}`} aria-describedby={`route-detail-${id}`} />
            <span className="route-code" lang="en">{shortName(id)}</span>
            <span className="route-description">
              <strong lang="en">{ROUTE_INFO[id].method}</strong>
              <span id={`route-detail-${id}`}>{ROUTE_INFO[id].detail}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
