import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const staticPresentation = "(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-contrast: more)";

const settle = "cubic-bezier(.2,.75,.25,1)";

// A stable React ref lets this start when a page's real content is mounted,
// including job details that arrive after the route's loading state.
export function readingMotion(main: HTMLElement | null) {
  if (!main || typeof IntersectionObserver === "undefined" || !main.animate) return;
  const preference = window.matchMedia?.(staticPresentation);
  if (!preference || preference.matches) return;

  const selectors = [
    ".content-section h2", ".content-section h2 + p", ".branch-grid h3", ".branch-grid p",
    ".instruction-list > li", ".stage-list > li",
    ".workspace-card h2", ".detail-heading h2", ".detail-heading p",
  ].join(",");
  const offscreen = new Set<Element>();
  const active = new Set<Animation>();
  const observer = new IntersectionObserver((entries) => {
    let order = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        offscreen.add(target);
        continue;
      }
      observer.unobserve(target);
      // Text already in view arrives with the page. Only ease in later reading.
      if (!offscreen.delete(target)) continue;
      const animation = target.animate(
        [{ opacity: .78, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
        { duration: 260, delay: Math.min(order++, 3) * 65, easing: settle, fill: "backwards" },
      );
      active.add(animation);
      const release = () => { active.delete(animation); };
      void animation.finished.then(release, release);
    }
  }, { rootMargin: "0px 0px -16px", threshold: .03 });
  for (const target of main.querySelectorAll(selectors)) {
    if (!target.hasAttribute("data-route-reveal")) observer.observe(target);
  }

  function stop() {
    observer.disconnect();
    offscreen.clear();
    for (const animation of active) animation.cancel();
    active.clear();
    preference.removeEventListener("change", stop);
  }
  preference.addEventListener("change", stop);
  return stop;
}

export function usePageMotion() {
  const { pathname, hash } = useLocation();
  const navigation = useNavigationType();
  const previousPath = useRef<string | null>(null);

  useLayoutEffect(() => {
    const firstPage = previousPath.current === null;
    const changedPage = !firstPage && previousPath.current !== pathname;
    previousPath.current = pathname;
    if (navigation === "POP") {
      // Direct links to public sections arrive before React mounts their targets.
      // Leave history restoration and account URL fragments to their owners.
      const publicSection = /^\/about\/?$/i.test(pathname) ||
        (pathname === "/" && (hash === "#routes" || hash === "#surface-study"));
      if (!firstPage || !publicSection || !hash || window.scrollY || window.scrollX) return;
      const [load] = performance.getEntriesByType?.("navigation") ?? [];
      if ((load as PerformanceNavigationTiming | undefined)?.type !== "navigate") return;
    }

    const section = hash && document.getElementById(hash.slice(1));
    if (section) {
      section.scrollIntoView({ behavior: "instant" });
    } else if (changedPage && (window.scrollY || window.scrollX)) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }

    if (!changedPage || pathname === "/" || hash || document.hidden) return;
    const preference = window.matchMedia?.(staticPresentation);
    if (!preference || preference.matches) return;
    const animations: Animation[] = [];
    let pending: MutationObserver | undefined;
    function revealText() {
      const main = document.querySelector("main");
      if (!main?.querySelector('[data-route-reveal="title"]')) return false;
      pending?.disconnect();
      let delay = 0;
      for (const [part, duration] of [["title", 230], ["lead", 180], ["detail", 160]] as const) {
        const text = main.querySelector<HTMLElement>(`[data-route-reveal="${part}"]`);
        if (!text?.animate) continue;
        // Only the text moves. The form, its focus ring, and live values stay available.
        animations.push(text.animate([
          { clipPath: "inset(0 0 100% 0)", transform: part === "title" ? "translateY(.22em)" : "translateY(.12em)" },
          { clipPath: "inset(-8% -1% -8% -1%)", transform: "none" },
        ], { duration, delay, easing: settle, fill: "backwards" }));
        delay += duration + 20;
      }
      return true;
    }
    if (!revealText() && pathname.startsWith("/workspace")) {
      const outlet = document.getElementById("main-content");
      if (outlet) {
        // A session restore or job fetch can mount the actual header after navigation.
        pending = new MutationObserver(revealText);
        pending.observe(outlet, { childList: true, subtree: true });
      }
    }
    const cancel = () => {
      pending?.disconnect();
      for (const animation of animations) animation.cancel();
    };
    preference.addEventListener("change", cancel);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      preference.removeEventListener("change", cancel);
      document.removeEventListener("visibilitychange", cancel);
      cancel();
    };
  }, [pathname, hash, navigation]);
}
