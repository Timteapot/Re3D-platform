import { useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigationType } from "react-router-dom";

import { ActionArrow } from "../components/ActionArrow";
import HomeModel from "../home/HomeModel";
import { OpeningDoorLeaf } from "../home/OpeningDrawing";
import RouteCatalogue from "../home/RouteCatalogue";
import SurfaceComparison from "../home/SurfaceComparison";
import { exhibits, reconstruction } from "../home/exhibits";
import { useTitleLight } from "../home/useTitleLight";
import "../home/typography.css";
import "../home/exhibit.css";
import "../home/home-arrival.css";

const openingPreference = "(prefers-reduced-motion: no-preference) and (forced-colors: none) and (prefers-contrast: no-preference)";
let homeVisited = false;
const exhibitWires = [
  { name: "trunk", d: "M 0 50 H 22 L 38 44 H 51" },
  { name: "source", d: "M 51 44 V 34 L 74 25 H 100" },
  { name: "switch", d: "M 51 44 V 65 L 74 75 H 100" },
] as const;

export function HomePage() {
  const wiringId = useId();
  const [index, setIndex] = useState(0);
  const [{ visible, switched }, setDisplay] = useState({ visible: 0, switched: false });
  const navigation = useNavigationType();
  const { hash } = useLocation();
  const [entryPhase, setEntryPhase] = useState<"opening" | "arriving" | "ready">(() => {
    const visit = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const initialVisit = !homeVisited && visit?.type !== "back_forward" && !window.scrollY;
    const play = (navigation !== "POP" || initialVisit) && !hash && !document.hidden &&
      Boolean(window.matchMedia?.(openingPreference).matches);
    return play ? "opening" : "ready";
  });
  const opening = entryPhase === "opening";
  const entryActive = entryPhase !== "ready";
  const [openingGate] = useState(() => opening ? new AbortController() : undefined);
  const title = useRef<HTMLHeadingElement>(null);
  const exhibitPicker = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLElement>(null);
  const skipEntry = useCallback(() => {
    setEntryPhase("ready");
    openingGate?.abort();
  }, [openingGate]);
  const beginArrival = () => {
    setEntryPhase("arriving");
    openingGate?.abort();
  };
  useLayoutEffect(() => { homeVisited = true; }, []);
  useLayoutEffect(() => {
    if (!entryActive) return;
    const preference = window.matchMedia(openingPreference);
    const leaveHero = () => { if (window.scrollY > 0) skipEntry(); };
    preference.addEventListener("change", skipEntry);
    document.addEventListener("visibilitychange", skipEntry);
    window.addEventListener("pagehide", skipEntry);
    window.addEventListener("keydown", skipEntry, true);
    window.addEventListener("pointerdown", skipEntry, true);
    window.addEventListener("focusin", skipEntry, true);
    window.addEventListener("scroll", leaveHero, { passive: true });
    return () => {
      preference.removeEventListener("change", skipEntry);
      document.removeEventListener("visibilitychange", skipEntry);
      window.removeEventListener("pagehide", skipEntry);
      window.removeEventListener("keydown", skipEntry, true);
      window.removeEventListener("pointerdown", skipEntry, true);
      window.removeEventListener("focusin", skipEntry, true);
      window.removeEventListener("scroll", leaveHero);
    };
  }, [entryActive, skipEntry]);
  useLayoutEffect(() => {
    if (!opening || !title.current || !screen.current) return;
    const backdrop = screen.current;
    // The slots stay in normal flow. Transform only the words inside them, so
    // measurements always describe the final layout, even during the flight.
    const slots = Array.from(title.current.querySelectorAll<HTMLElement>(":scope > span"));
    const inkSlots = backdrop.querySelectorAll<HTMLElement>(":scope > .opening-ink-slot");
    const placeWords = () => {
      const view = backdrop.getBoundingClientRect();
      const boxes = slots.map(slot => slot.getBoundingClientRect());
      const [first, last] = boxes;
      if (!(view.width && view.height && first.width && last.width)) return;
      const rowGap = Math.max(first.height, last.height) * .10;
      const indent = first.width * .44;
      const spread = Math.max(first.width, indent + last.width);
      const height = first.height + rowGap + last.height;
      const scale = Math.min(3, view.width * .92 / spread, view.height * .74 / height);
      const left = view.left + (view.width - spread * scale) / 2;
      const top = view.top + (view.height - height * scale) / 2;
      const inlineDestination = last.top < first.bottom - 1;
      // Clear the centre early. On narrow screens keep separate rows until the
      // two words fit side by side at the smaller size.
      const midFirstX = inlineDestination ? (left + first.left) / 2 : first.left;
      const wordGap = first.height * .18;
      const midScale = inlineDestination
        ? Math.min((scale + 1) / 2, (view.right - midFirstX - view.width * .035) / (first.width + wordGap + last.width))
        : 1 + (scale - 1) * .16;
      const midLastX = inlineDestination ? midFirstX + (first.width + wordGap) * midScale : last.left;
      const targetCenterY = (first.top + last.bottom) / 2;
      const midCenterY = (view.top + view.height / 2 + targetCenterY) / 2;
      slots.forEach((slot, i) => {
        const box = boxes[i];
        const startX = left + (i === 0 ? 0 : indent * scale);
        const startY = top + (i === 0 ? 0 : (first.height + rowGap) * scale);
        // Keep both rows clear until the words have enough horizontal space
        // to join the mobile headline. On desktop they stay on separate rows.
        const midTop = midCenterY + (i === 0 ? -first.height - rowGap / 2 : rowGap / 2) * midScale;
        const entryX = i === 0 ? view.left - box.width * scale : view.right;
        const ink = inkSlots[i];
        ink.style.left = `${box.left - view.left}px`;
        ink.style.top = `${box.top - view.top}px`;
        // Both inks follow exactly the same path. The navy curtain clips the
        // light ink and exposes the real heading underneath as its edge passes.
        for (const layer of [slot, ink]) {
          layer.style.setProperty("--entry-x", `${entryX - box.left}px`);
          layer.style.setProperty("--opening-x", `${startX - box.left}px`);
          layer.style.setProperty("--opening-y", `${startY - box.top}px`);
          layer.style.setProperty("--opening-scale", String(scale));
          layer.style.setProperty("--mid-x", `${(i === 0 ? midFirstX : midLastX) - box.left}px`);
          layer.style.setProperty("--mid-y", `${midTop - box.top}px`);
          layer.style.setProperty("--mid-scale", String(midScale));
        }
      });
    };
    placeWords();
    // Re-measure when the preloaded display font replaces the fallback or
    // the route restores its scroll position before the first frame.
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(placeWords);
    for (const slot of slots) observer?.observe(slot);
    // A late service banner above the hero can move the words without resizing them.
    const shell = title.current.closest(".app-shell");
    if (shell) observer?.observe(shell);
    const frame = window.requestAnimationFrame(placeWords);
    const visualViewport = window.visualViewport;
    const initialWidth = window.innerWidth, initialHeight = window.innerHeight;
    const initialScale = visualViewport?.scale, initialVisualHeight = visualViewport?.height;
    const onResize = () => {
      // Mounting a long page can narrow only the visual viewport when its
      // scrollbar appears. Remeasure that frame; cancel for resize or zoom.
      if (window.innerWidth !== initialWidth || window.innerHeight !== initialHeight ||
          visualViewport?.scale !== initialScale || visualViewport?.height !== initialVisualHeight) {
        skipEntry();
      } else {
        placeWords();
      }
    };
    window.addEventListener("resize", onResize);
    visualViewport?.addEventListener("resize", onResize);
    // Also release the model if CSS animations were interrupted or unavailable.
    const deadline = window.setTimeout(skipEntry, 2020);
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      for (const slot of slots) {
        for (const name of ["--entry-x", "--opening-x", "--opening-y", "--opening-scale", "--mid-x", "--mid-y", "--mid-scale"]) {
          slot.style.removeProperty(name);
        }
      }
      window.clearTimeout(deadline);
      window.removeEventListener("resize", onResize);
      visualViewport?.removeEventListener("resize", onResize);
    };
  }, [opening, skipEntry]);
  const [lightMode, setLightMode] = useState<"static" | "pointer">("pointer");
  const exhibit = exhibits[visible];
  const next = exhibits[(index + 1) % exhibits.length];
  function showReconstruction() {
    const slot = exhibits.indexOf(reconstruction);
    if (slot < 0) return;
    setIndex(slot);
    exhibitPicker.current?.querySelector<HTMLInputElement>(`[data-piece="${reconstruction.id}"] input`)?.focus({ preventScroll: true });
    document.getElementById("exhibit-view")?.scrollIntoView?.({ block: "center", behavior: "instant" });
  }
  const lightTrial = exhibit.id === "avocado" || exhibit.id === "antique-camera";
  const { lightRef, available } = useTitleLight(exhibit.id, lightTrial && lightMode === "pointer");
  const present = useCallback((url: string) => {
    const displayed = exhibits.findIndex((item) => item.model.url === url);
    if (displayed < 0) return;
    setDisplay((current) => current.visible === displayed ? current : { visible: displayed, switched: true });
  }, []);
  return (
    <main className="home-page" data-entry={entryPhase}
      onClickCapture={entryActive ? skipEntry : undefined}>
      <section className="scene-exhibit" data-exhibit={exhibit.id} data-opening={opening ? "playing" : undefined}
        data-switched={switched || undefined} aria-labelledby="exhibit-title">
        <div className="exhibit-layout page">
          <header className="exhibit-intro">
            {opening && <div className="home-opening-light" aria-hidden="true"><OpeningDoorLeaf half="lower" /></div>}
            <svg className="title-filter-defs" width="0" height="0" aria-hidden="true" focusable="false">
              <defs>
                <filter id="title-intaglio" colorInterpolationFilters="sRGB">
                  <feGaussianBlur in="SourceAlpha" stdDeviation=".65" result="softEdge" />
                  <feOffset in="softEdge" dx="1.2" dy="1.7" result="towardFloor" />
                  <feComposite in="SourceAlpha" in2="towardFloor" operator="out" result="innerShade" />
                  <feFlood floodColor="#243335" floodOpacity=".70" />
                  <feComposite in2="innerShade" operator="in" result="shade" />
                  <feOffset in="softEdge" dx="-.75" dy="-1" result="towardLight" />
                  <feComposite in="SourceAlpha" in2="towardLight" operator="out" result="innerLip" />
                  <feFlood floodColor="#e6e9e5" floodOpacity=".58" />
                  <feComposite in2="innerLip" operator="in" result="lip" />
                  <feMerge>
                    <feMergeNode in="SourceGraphic" />
                    <feMergeNode in="shade" />
                    <feMergeNode in="lip" />
                  </feMerge>
                </filter>
              </defs>
            </svg>
            <h1 id="exhibit-title" lang="en" ref={title}>
              <span><span className="opening-word">Photos</span></span>{" "}
              <span className="title-result"><span className="opening-word" onAnimationEnd={opening ? event => {
                if (event.target === event.currentTarget && event.animationName === "home-title-lands") beginArrival();
              } : undefined}>to{" "}
                  <em ref={lightRef} className="title-relief"
                    data-light-mode={lightTrial ? (available ? lightMode : "static") : undefined}>3D.</em>
              </span></span>
              {opening && (
                <i ref={screen} className="home-opening-screen" aria-hidden="true">
                  <OpeningDoorLeaf half="upper" />
                  <span className="opening-ink-slot"><span className="opening-ink">Photos</span></span>
                  <span className="opening-ink-slot title-result"><span className="opening-ink">to{" "}<em>3D.</em></span></span>
                </i>
              )}
            </h1>
            <p><span>用同一组照片，</span><span>比较不同路线的几何与纹理。</span></p>
            <div className="exhibit-actions">
              <Link className="exhibit-start" to="/workspace">
                进入重建工作台
                <ActionArrow />
              </Link>
              <a className="exhibit-anchor" href="#routes"><span>浏览路线</span><span aria-hidden="true">↓</span></a>
            </div>
          </header>

          <figure className="exhibit-sample" aria-labelledby="sample-name">
            <div className="home-model-stage" id="exhibit-view">
              <div className="stage-paper" aria-hidden="true">
                {exhibits.map((item) => (
                  <i key={item.id} className={`paper-${item.id}`} data-active={item === exhibit} />
                ))}
              </div>
              <HomeModel model={exhibits[index].model} onPresent={present} openingSignal={openingGate?.signal} />
            </div>
            <figcaption className="exhibit-caption">
              <div className="exhibit-leaders" aria-hidden="true">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
                  <defs>
                    {exhibitWires.map(({ name, d }) => (
                      <mask key={name} id={`${wiringId}-${name}`} maskUnits="userSpaceOnUse"
                        x="-4" y="-4" width="108" height="108" style={{ maskType: "alpha" }}>
                        <path className={`leader-reveal leader-${name}`} pathLength="1" d={d} />
                      </mask>
                    ))}
                  </defs>
                  {exhibitWires.map(({ name, d }) => (
                    <path key={name} className="leader-wire" d={d} mask={`url(#${wiringId}-${name})`} />
                  ))}
                </svg>
                <i className="leader-origin" /><i className="leader-fork" />
              </div>
              <div className="leader-terminal source-terminal" aria-hidden="true"><i /></div>
              <div className="leader-terminal switch-terminal" aria-hidden="true"><i /></div>
              <section className="exhibit-note source-note" aria-labelledby="sample-name">
                <a className="sample-label" href={exhibit.href}><span>{exhibit.source}</span><span aria-hidden="true">↗</span></a>
                <h2 id="sample-name" lang="en" aria-live="polite" aria-atomic="true">
                  {exhibits.map((item) => (
                    <span key={item.id} className="sample-title-size" aria-hidden="true" data-name={item.name} />
                  ))}
                  <span className="sample-title" key={exhibit.name}>{exhibit.name}</span>
                </h2>
                <dl className="sample-credits" key={exhibit.model.url}>
                  {exhibit.credits.map((credit) => (
                    <div key={credit.label}>
                      <dt>{credit.label}</dt>
                      <dd>{credit.href ? <a href={credit.href}><span>{credit.value}</span></a> : credit.value}</dd>
                    </div>
                  ))}
                </dl>
                {available && (
                  <fieldset className="title-light-options" disabled={!lightTrial} aria-hidden={!lightTrial}>
                    <legend>「3D.」标题光照</legend>
                    <label><input type="radio" name="title-light" value="static" checked={lightMode === "static"}
                      onChange={() => setLightMode("static")} /><span>静态凹刻</span></label>
                    <label title="在标题的 3D. 字面上移动鼠标"><input type="radio" name="title-light" value="pointer"
                      checked={lightMode === "pointer"} onChange={() => setLightMode("pointer")} /><span>鼠标控光</span></label>
                  </fieldset>
                )}
              </section>
              <button
                type="button" className="exhibit-note scene-switch" aria-controls="exhibit-view"
                aria-label={`切换模型，下一件展品 ${next.name}`}
                onAnimationEnd={entryPhase === "arriving" ? event => {
                  if (event.target === event.currentTarget && event.animationName === "home-note-arrives") setEntryPhase("ready");
                } : undefined}
                onClick={() => setIndex((current) => (current + 1) % exhibits.length)}
              >
                <span className="switch-top" aria-hidden="true">
                  <span className="switch-count"><b key={exhibit.id}>{String(visible + 1).padStart(2, "0")}</b> <span>/</span> {String(exhibits.length).padStart(2, "0")}</span>
                </span>
                <span className="switch-action" aria-hidden="true">
                  <span>切换模型</span>
                  <svg viewBox="0 0 32 32" fill="none">
                    <path d="M5.5 15.25a10.6 10.6 0 0 1 18.15-6.7L26.5 11.5m0-6.5v6.5H20M26.5 16.75a10.6 10.6 0 0 1-18.15 6.7L5.5 20.5m0 6.5v-6.5H12" />
                  </svg>
                </span>
              </button>
            </figcaption>
          </figure>
        </div>
        <div className="exhibit-picker page" role="radiogroup" aria-labelledby="picker-label" ref={exhibitPicker}>
          <h2 id="picker-label">选择展品</h2>
          <div className="picker-track" style={{ "--slot": index, "--items": exhibits.length } as CSSProperties}>
            {exhibits.map((item, slot) => (
              <label key={item.id} className="picker-choice" data-piece={item.id}>
                <input type="radio" name="home-exhibit" checked={slot === index} onChange={() => setIndex(slot)}
                  aria-label={`${item.name}，${item.category}`} aria-controls="exhibit-view" />
                <img src={`/visuals/thumbs/${item.id}.webp`} alt="" width="72" height="58" />
                <span className="picker-copy">
                  <span className="picker-category">{item.category}</span>
                  <strong lang="en">{item.name}</strong>
                </span>
              </label>
            ))}
          </div>
        </div>
      </section>

      <RouteCatalogue />
      <SurfaceComparison onViewModel={showReconstruction} />
    </main>
  );
}
