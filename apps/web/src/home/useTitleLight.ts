import { useLayoutEffect, useRef, useState } from "react";

const mouseLighting = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (prefers-contrast: no-preference)";

function relativePosition(point: number, origin: number, length: number) {
  return Math.max(-1, Math.min(1, 2 * (point - origin) / length - 1));
}

export function useTitleLight(exhibitId: string, enabled: boolean) {
  const lightRef = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState(false);

  useLayoutEffect(() => {
    const media = window.matchMedia?.(mouseLighting);
    if (!media) return;
    const update = () => setAvailable(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    const title = lightRef.current;
    if (!title || !enabled || !available) return;
    let frame: number | undefined;
    let clientX = 0, clientY = 0;

    const reset = () => {
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = undefined;
      title.style.removeProperty("--light-x");
      title.style.removeProperty("--light-y");
    };

    const paint = () => {
      frame = undefined;
      const { left, top, width, height } = title.getBoundingClientRect();
      if (!width || !height) return;
      title.style.setProperty("--light-x", relativePosition(clientX, left, width).toFixed(3));
      title.style.setProperty("--light-y", relativePosition(clientY, top, height).toFixed(3));
    };

    function point(event: PointerEvent) {
      if (event.pointerType !== "mouse" || event.buttons !== 0) {
        reset();
        return;
      }
      clientX = event.clientX;
      clientY = event.clientY;
      if (frame === undefined) frame = window.requestAnimationFrame(paint);
    }

    title.addEventListener("pointermove", point, { passive: true });
    title.addEventListener("pointerleave", reset);
    title.addEventListener("pointercancel", reset);
    title.addEventListener("pointerdown", reset);
    window.addEventListener("blur", reset);
    return () => {
      title.removeEventListener("pointermove", point);
      title.removeEventListener("pointerleave", reset);
      title.removeEventListener("pointercancel", reset);
      title.removeEventListener("pointerdown", reset);
      window.removeEventListener("blur", reset);
      reset();
    };
  }, [available, enabled, exhibitId]);

  return { lightRef, available };
}
