const easeOut = (t: number) => t * (2 - t);
const smoothStep = (t: number) => t * t * (3 - 2 * t);
const tracks = [
  { selector: "h3", property: "--title-at", delay: 0, duration: 600, ease: easeOut },
  { selector: ".algorithm-copy > p", property: "--text-at", delay: 70, duration: 600, ease: easeOut },
  { selector: ".algorithm-plate-slot", property: "--plate-progress", delay: 90, duration: 1120, ease: smoothStep },
  { selector: ".algorithm-formula", property: "--formula-at", delay: 180, duration: 640, ease: smoothStep },
  { selector: ".algorithm-key", property: "--key-at", delay: 250, duration: 620, ease: smoothStep },
] as const;

type Track = typeof tracks[number];
type Entry = { step: HTMLElement; track: Track; startedAt?: number };

export function revealAlgorithms(section: HTMLElement | null) {
  if (!section || !window.matchMedia || typeof IntersectionObserver === "undefined") return;
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference) and (forced-colors: none) and (prefers-contrast: no-preference)");
  const steps = [...section.querySelectorAll<HTMLElement>(".algorithm-step")];
  const entries = new Map<Element, Entry>();
  const plates = steps.map(step => step.querySelector<HTMLElement>(".algorithm-plate-slot")!);
  const glyphs = steps.map(step => step.querySelector(".algorithm-glyph")!);
  for (const step of steps) {
    for (const track of tracks) entries.set(step.querySelector(track.selector)!, { step, track });
  }

  const playing = new Set<Entry>();
  const openedSteps = new Set<HTMLElement>();
  const visible = new Map<Element, number>();
  let observer: IntersectionObserver | undefined;
  let frame = 0;
  let lastScrollY = 0;

  function updateLoops() {
    let active = -1;
    let best = 0;
    for (let i = 0; i < plates.length; i++) {
      const ratio = visible.get(plates[i]) ?? 0;
      const plate = entries.get(plates[i])!;
      if (!document.hidden && ratio >= .45 && ratio > best && plate.startedAt !== undefined && !playing.has(plate)) {
        active = i;
        best = ratio;
      }
    }
    steps.forEach((step, i) => {
      step.toggleAttribute("data-looping", i === active);
      step.toggleAttribute("data-glyph-looping", !document.hidden && (visible.get(glyphs[i]) ?? 0) >= .45);
    });
  }

  function advance(now: number) {
    frame = 0;
    if (document.hidden) return;
    let plateFinished = false;
    for (const entry of playing) {
      const { step, track } = entry;
      const t = Math.max(0, Math.min(1, (now - entry.startedAt!) / track.duration));
      step.style.setProperty(track.property, String(track.ease(t)));
      if (t === 1) {
        playing.delete(entry);
        if (track.property === "--plate-progress") plateFinished = true;
      }
    }
    if (plateFinished) updateLoops();
    schedule();
  }

  function schedule() {
    if (!document.hidden && playing.size && !frame) frame = window.requestAnimationFrame(advance);
  }

  function alignSheet(step: HTMLElement, box: DOMRectReadOnly) {
    const viewHeight = window.innerHeight;
    const anchorX = document.documentElement.clientWidth / 2 - box.left;
    // If only the top of the slot is visible, keep the first stroke inside that strip.
    const lowEdge = Math.min(.16 * box.height, viewHeight - box.top - 8);
    const anchorY = Math.min(.81 * box.height, Math.max(0, lowEdge, .85 * viewHeight - box.top));
    step.style.setProperty("--sheet-start-x", `${anchorX.toFixed(1)}px`);
    step.style.setProperty("--sheet-anchor-y", `${anchorY.toFixed(1)}px`);
  }
  function onScroll() {
    const y = Math.max(0, window.scrollY);
    const movingUp = y < lastScrollY;
    lastScrollY = y;
    if (!movingUp || !openedSteps.size) return;

    // Check the whole article, including on a jump that skips the viewport
    // between two observer samples. Never fold a partly visible paragraph.
    const bottom = document.documentElement.clientHeight || window.innerHeight;
    const below = [...openedSteps].filter(step => step.getBoundingClientRect().top >= bottom);
    if (!below.length) return;
    for (const step of below) {
      openedSteps.delete(step);
      for (const entry of entries.values()) {
        if (entry.step !== step) continue;
        playing.delete(entry);
        entry.startedAt = undefined;
        step.style.setProperty(entry.track.property, "0");
      }
    }
    updateLoops();
  }
  function resizeSheets() {
    plates.forEach((plate, i) => {
      if (playing.has(entries.get(plate)!)) alignSheet(steps[i], plate.getBoundingClientRect());
    });
  }
  function visibilityChanged() {
    updateLoops();
    schedule();
  }

  function disconnect() {
    observer?.disconnect();
    observer = undefined;
    window.cancelAnimationFrame(frame);
    frame = 0;
    playing.clear();
    visible.clear();
    openedSteps.clear();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", resizeSheets);
    document.removeEventListener("visibilitychange", visibilityChanged);
    for (const step of steps) {
      for (const track of tracks) step.style.removeProperty(track.property);
      step.style.removeProperty("--sheet-start-x");
      step.style.removeProperty("--sheet-anchor-y");
      step.removeAttribute("data-looping");
      step.removeAttribute("data-glyph-looping");
    }
  }
  function configure() {
    disconnect();
    if (!motion.matches) return;
    for (const entry of entries.values()) {
      entry.step.style.setProperty(entry.track.property, entry.startedAt === undefined ? "0" : "1");
      if (entry.startedAt !== undefined) openedSteps.add(entry.step);
    }
    observer = new IntersectionObserver((changes, source) => {
      if (source !== observer) return;
      const now = performance.now();
      for (const { target, isIntersecting, intersectionRatio, boundingClientRect: box } of changes) {
        const ratio = isIntersecting ? intersectionRatio : 0;
        visible.set(target, ratio);
        const entry = entries.get(target);
        if (!entry || entry.startedAt !== undefined || ratio < .06 || !box.height || !box.width) continue;
        entry.startedAt = now + entry.track.delay;
        playing.add(entry);
        openedSteps.add(entry.step);
        if (entry.track.property === "--plate-progress") alignSheet(entry.step, box);
      }
      updateLoops();
      schedule();
    }, { threshold: [0, .06, .45, .75, 1] });
    for (const target of entries.keys()) observer.observe(target);
    for (const glyph of glyphs) observer.observe(glyph);
    lastScrollY = Math.max(0, window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("resize", resizeSheets);
  }
  configure();
  motion.addEventListener("change", configure);
  return () => {
    motion.removeEventListener("change", configure);
    disconnect();
  };
}
