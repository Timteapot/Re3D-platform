import { useId } from "react";
import "./thread-field.css";

const width = 540;
const height = 188;
const columns = 89;
const segments = 28;
const staticMode = "(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-contrast: more)";

// Pin both ends of every thread. Two overlapping folds make the resting
// silhouette readable even when the user never moves the pointer.
const threads = Array.from({ length: columns }, (_, i) => {
  const u = i / (columns - 1);
  return Array.from({ length: segments + 1 }, (_, j) => {
    const v = j / segments;
    const pin = Math.sin(Math.PI * v) * Math.sin(Math.PI * u);
    const fold = 30 * Math.sin(7 * u + 3.8 * v) + 19 * Math.sin(12 * u - 4.8 * v + .8);
    return { x: 1 + u * (width - 2) + pin * fold, y: height * v, pin };
  });
});

function threadPath(cx: number, cy: number, strength: number, drag: number) {
  return threads.map(thread => thread.map(({ x, y, pin }, j) => {
    const dx = (cx - x) / 90;
    const dy = (cy - y) / 62;
    const pull = strength * pin * Math.exp(-(dx * dx + dy * dy));
    const offset = pull * (78 * dx + 27 * dy + drag);
    return `${j ? "L" : "M"}${(x + offset).toFixed(1)} ${y.toFixed(1)}`;
  }).join("")).join("");
}
const restingPath = threadPath(0, 0, 0, 0);
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

function bindField(svg: SVGSVGElement | null) {
  if (!svg) return;
  const field = svg;
  const drawing = field.querySelector("path")!;
  const preference = window.matchMedia?.(staticMode);
  let x = width / 2, y = height / 2;
  let targetX = x, targetY = y;
  let strength = 0, targetStrength = 0, drag = 0;
  let frame = 0, previousTime = 0;

  function reset() {
    cancelAnimationFrame(frame);
    frame = previousTime = strength = targetStrength = drag = 0;
    x = targetX = width / 2;
    y = targetY = height / 2;
    drawing.setAttribute("d", restingPath);
  }

  function paint(now: number) {
    const dt = previousTime ? clamp(now - previousTime, 1, 48) : 16;
    previousTime = now;
    const ease = 1 - Math.exp(-dt / 78);
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    // Let the fabric unwind more slowly after the pointer leaves.
    strength += (targetStrength - strength) * (1 - Math.exp(-dt / (targetStrength ? 85 : 155)));
    drag *= Math.exp(-dt / 160);
    if (!targetStrength && strength < .006) { reset(); return; }
    drawing.setAttribute("d", threadPath(x, y, strength, drag));
    if (Math.abs(x - targetX) + Math.abs(y - targetY) + Math.abs(drag) > .2 ||
        Math.abs(strength - targetStrength) > .003) {
      frame = requestAnimationFrame(paint);
    } else {
      frame = previousTime = 0;
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function aim(nextX: number, nextY: number) {
    if (preference?.matches) return;
    if (strength < .006) {
      x = nextX;
      y = nextY;
    } else {
      drag = clamp(drag + (nextX - targetX) * .65, -70, 70);
    }
    targetX = nextX;
    targetY = nextY;
    targetStrength = 1.45;
    schedule();
  }
  function point(event: PointerEvent) {
    if (!event.isPrimary || preference?.matches) return;
    const rect = field.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    aim(clamp((event.clientX - rect.left) / rect.width, 0, 1) * width,
      clamp((event.clientY - rect.top) / rect.height, 0, 1) * height);
    if (event.type === "pointerdown") strength = Math.max(strength, .85);
  }
  function release() {
    targetStrength = 0;
    if (strength || frame) schedule();
  }
  function lift(event: PointerEvent) {
    if (event.isPrimary && event.pointerType !== "mouse") release();
  }
  function key(event: KeyboardEvent) {
    if (preference?.matches || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") { reset(); return; }
    const step = 32;
    switch (event.key) {
      case "ArrowLeft": aim(clamp(targetX - step, 0, width), targetY); break;
      case "ArrowRight": aim(clamp(targetX + step, 0, width), targetY); break;
      case "ArrowUp": aim(targetX, clamp(targetY - step, 0, height)); break;
      case "ArrowDown": aim(targetX, clamp(targetY + step, 0, height)); break;
      default: return;
    }
    event.preventDefault();
  }
  function configure() {
    field.tabIndex = preference?.matches ? -1 : 0;
    reset();
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  for (const type of ["pointerenter", "pointermove", "pointerdown"] as const)
    field.addEventListener(type, point, options);
  field.addEventListener("pointerup", lift, options);
  field.addEventListener("pointercancel", release, options);
  field.addEventListener("pointerleave", release, options);
  field.addEventListener("blur", release, options);
  field.addEventListener("keydown", key, options);
  document.addEventListener("visibilitychange", reset, options);
  preference?.addEventListener("change", configure);
  configure();
  return () => {
    events.abort();
    preference?.removeEventListener("change", configure);
    cancelAnimationFrame(frame);
  };
}

export function ThreadField() {
  const id = useId();
  return (
    <div className="auth-thread-strip">
      <svg className="auth-thread-field" ref={bindField} viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none" role="img" aria-label="随指针弯曲的线场"
        aria-describedby={id + "-help"} tabIndex={0}>
        <desc id={id + "-help"}>移动指针、轻触或用方向键拨动线条。按 Escape 复位。</desc>
        <defs>
          <linearGradient id={id} x1="0%" y1="85%" x2="100%" y2="15%">
            <stop stopColor="var(--spec-ink)" /><stop offset=".48" stopColor="var(--spec-blue)" />
            <stop offset="1" stopColor="var(--lab-action)" />
          </linearGradient>
        </defs>
        <path d={restingPath} stroke={`url(#${id})`} fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
