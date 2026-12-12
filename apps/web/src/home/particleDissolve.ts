export type Still = HTMLCanvasElement | HTMLImageElement;

// Match the viewer's object-fit:contain for a poster, a photographed pose or a partial handoff.
export function drawStill(ctx: CanvasRenderingContext2D, source: Still, opacity = 1) {
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!width || !height || opacity <= 0) return;
  const scale = Math.min(ctx.canvas.width / width, ctx.canvas.height / height);
  const w = width * scale, h = height * scale;
  ctx.globalAlpha = opacity;
  ctx.drawImage(source, (ctx.canvas.width - w) / 2, (ctx.canvas.height - h) / 2, w, h);
}

const slope = .22;
const duration = 900;

export function createParticleDissolve(source: Still, width: number, height: number) {
  if (!width || !height) return null;
  const probe = document.createElement("canvas");
  const scale = Math.min(1, 176 / Math.max(width, height));
  probe.width = Math.max(1, Math.round(width * scale));
  probe.height = Math.max(1, Math.round(height * scale));
  const sampler = probe.getContext("2d", { willReadFrequently: true });
  if (!sampler) return null;

  let rgba: Uint8ClampedArray;
  try {
    drawStill(sampler, source);
    rgba = sampler.getImageData(0, 0, probe.width, probe.height).data;
  } catch {
    // An unreadable poster can still be displayed normally.
    return null;
  }
  const sx = width / probe.width, sy = height / probe.height;
  const opaque: number[] = [];
  let first = Infinity, last = -Infinity;
  for (let i = 0; i < rgba.length; i += 4) {
    // The soft ground shadow peaks at .31 alpha. Keep it in the original image only.
    if (rgba[i + 3] < 150) continue;
    const pixel = i / 4;
    const along = (pixel % probe.width + .5) * sx + (Math.floor(pixel / probe.width) + .5) * sy * slope;
    first = Math.min(first, along);
    last = Math.max(last, along);
    opaque.push(pixel);
  }
  if (!opaque.length) return null;

  const canvas = document.createElement("canvas");
  canvas.className = "home-model-dissolve";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const feather = Math.max(5, (last - first) * .075);
  const span = last - first + 2 * feather;
  const travel = Math.min(width, height) * .15;
  const count = Math.min(opaque.length, 900, Math.ceil(width * height / 360));
  let seed = 1031;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const grains = Array.from({ length: count }, (_, i) => {
    // Stratify over occupied pixels, so thin legs and isolated pieces retain a share.
    const pixel = opaque[Math.floor((i + random()) * opaque.length / count)];
    const x = (pixel % probe.width + .5) * sx, y = (Math.floor(pixel / probe.width) + .5) * sy;
    const release = .76 * (x + slope * y - first + feather) / span;
    return {
      x, y, release: release - random() * .035, life: .18 + random() * .12,
      dx: -travel * (.28 + random() * .86), dy: travel * (random() * .68 - .60),
      radius: .72 + random() * 1.24,
      color: `rgb(${rgba[pixel * 4]} ${rgba[pixel * 4 + 1]} ${rgba[pixel * 4 + 2]})`,
    };
  });

  // Above the incoming image this canvas is the entire visible outgoing layer.
  // A rapid new selection can photograph it directly, including airborne particles.
  const paint = (progress: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (progress < .84) drawStill(ctx, source, Math.min(1, (.84 - progress) / .17));
    if (progress <= 0) return;

    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    const start = first - 2 * feather + span * progress / .76;
    const run = 2 * feather / (1 + slope * slope);
    const mask = ctx.createLinearGradient(start, 0, start + run, run * slope);
    mask.addColorStop(0, "transparent");
    mask.addColorStop(1, "black");
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    for (const grain of grains) {
      const age = (progress - grain.release) / grain.life;
      if (age <= 0 || age >= 1) continue;
      const drift = age * (1.5 - age * .5);
      ctx.globalAlpha = Math.min(1, age * 6) * (1 - age) * .94;
      ctx.fillStyle = grain.color;
      ctx.beginPath();
      ctx.arc(grain.x + grain.dx * drift, grain.y + grain.dy * drift, grain.radius * (1 - age * .48), 0, 2 * Math.PI);
      ctx.fill();
    }
  };
  paint(0);
  return { canvas, paint, duration };
}
